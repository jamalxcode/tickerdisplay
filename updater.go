package main

// "Check for Updates…" in the menu: compares the project folder with GitHub, and installs an
// update by running update.sh. When only the page changed, the bar just reloads; when the app's
// own code changed, update.sh rebuilds Tickerbar.app and the app restarts itself.

import (
	"bytes"
	"context"
	"fmt"
	"log"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

var upd struct {
	sync.Mutex
	behind  int
	changes string
	busy    bool
}

func git(args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute) // no network mustn't hang the menu
	defer cancel()
	cmd := exec.CommandContext(ctx, "/usr/bin/git", append([]string{"-C", baseDir()}, args...)...)
	out, err := cmd.CombinedOutput()
	return strings.TrimSpace(string(out)), err
}

func version() string {
	if v, err := git("log", "-1", "--format=%h · %cd", "--date=format:%d %b %Y"); err == nil && v != "" {
		return v
	}
	return "unknown"
}

// checkUpdates fetches and counts the commits on GitHub that this folder doesn't have.
func checkUpdates() (int, string, error) {
	if _, err := git("fetch", "--quiet", "origin"); err != nil {
		return 0, "", fmt.Errorf("couldn't reach GitHub: %v", err)
	}
	branch, err := git("branch", "--show-current")
	if err != nil || branch == "" {
		return 0, "", fmt.Errorf("the project folder isn't on a branch")
	}
	n, err := git("rev-list", "--count", "HEAD..origin/"+branch)
	if err != nil {
		return 0, "", fmt.Errorf("no branch %s on GitHub", branch)
	}
	behind, _ := strconv.Atoi(n)
	log, _ := git("log", "--format=• %s", "-n", "8", "HEAD..origin/"+branch)
	return behind, log, nil
}

func showUpdateState() {
	upd.Lock()
	behind, busy := upd.behind, upd.busy
	upd.Unlock()
	switch {
	case busy:
		menuSet("update", "Updating…", false)
	case behind > 0:
		menuSet("update", fmt.Sprintf("Install Update (%d new)…", behind), true)
	default:
		menuSet("update", "Check for Updates…", true)
	}
}

// updateChecker looks for updates shortly after launch and then every 6 hours.
func updateChecker() {
	time.Sleep(30 * time.Second)
	for {
		if behind, changes, err := checkUpdates(); err == nil {
			upd.Lock()
			upd.behind, upd.changes = behind, changes
			upd.Unlock()
			showUpdateState()
		}
		time.Sleep(6 * time.Hour)
	}
}

func updateClicked() {
	upd.Lock()
	if upd.busy {
		upd.Unlock()
		return
	}
	upd.busy = true
	upd.Unlock()
	defer func() { upd.Lock(); upd.busy = false; upd.Unlock(); showUpdateState() }()

	menuSet("update", "Checking…", false)
	behind, changes, err := checkUpdates()
	upd.Lock()
	upd.behind, upd.changes = behind, changes
	upd.Unlock()
	if err != nil {
		alert("Couldn't check for updates", err.Error())
		return
	}
	if behind == 0 {
		alert("Tickerbar is up to date", "Version "+version())
		return
	}
	more := ""
	if behind > 8 {
		more = fmt.Sprintf("\n…and %d more", behind-8)
	}
	if !confirm(fmt.Sprintf("%d update%s available", behind, map[bool]string{true: "s", false: ""}[behind > 1]),
		changes+more, "Install Update", "Later") {
		return
	}
	menuSet("update", "Updating…", false)
	out, err := runUpdate()
	if err != nil {
		tail := out
		if len(tail) > 1200 {
			tail = "…" + tail[len(tail)-1200:]
		}
		alert("The update didn't finish", tail)
		return
	}
	upd.Lock()
	upd.behind = 0
	upd.Unlock()
	if strings.Contains(out, "REBUILT ") {
		// a new Tickerbar.app was installed: start it and step aside
		log.Printf("update installed a new app; restarting")
		// its own process group, so it outlives this copy even under launchd
		restart := exec.Command("/bin/sh", "-c", fmt.Sprintf("sleep 1; /bin/launchctl kickstart gui/%d/%s 2>/dev/null || /usr/bin/open -n %q",
			os.Getuid(), loginLabel, appPath()))
		restart.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
		restart.Start()
		time.Sleep(200 * time.Millisecond)
		os.Exit(0)
	}
	reloadBars()
	alert("Tickerbar updated", "Now at version "+version())
}

func runUpdate() (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, "/bin/zsh", baseDir()+"/update.sh", "--from-app")
	cmd.Dir = baseDir()
	cmd.Env = append(os.Environ(), "PATH=/opt/homebrew/bin:/usr/local/go/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin")
	var buf bytes.Buffer
	cmd.Stdout, cmd.Stderr = &buf, &buf
	err := cmd.Run()
	log.Printf("update.sh:\n%s", buf.String())
	return buf.String(), err
}
