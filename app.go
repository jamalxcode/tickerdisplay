package main

// Tickerbar.app: a menu bar app that runs the data server, shows the ticker full-screen on the
// bar display (a web view, no browser), and offers the choices in its menu. The macOS calls are
// in app_darwin.m; everything else is here.

/*
#cgo CFLAGS: -x objective-c -fobjc-arc
#cgo LDFLAGS: -framework Cocoa -framework WebKit -framework EventKit
#include "app.h"
*/
import "C"

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"time"
	"unsafe"
)

// AppKit must run on the main thread: keep the main goroutine there.
func init() { runtime.LockOSThread() }

const barBase = "http://127.0.0.1:8787/"

func cs(s string) *C.char { return C.CString(s) }

// with frees the C strings after the call
func with(fn func(...*C.char), args ...string) {
	cargs := make([]*C.char, len(args))
	for i, a := range args {
		cargs[i] = cs(a)
	}
	fn(cargs...)
	for _, c := range cargs {
		C.free(unsafe.Pointer(c))
	}
}

func menuAdd(parent, id, title string, kind int) {
	with(func(c ...*C.char) { C.tbMenuAdd(c[0], c[1], c[2], C.int(kind)) }, parent, id, title)
}
func menuSet(id, title string, enabled bool) {
	e := 0
	if enabled {
		e = 1
	}
	with(func(c ...*C.char) { C.tbMenuSet(c[0], c[1], C.int(e)) }, id, title)
}
func alert(title, msg string) { with(func(c ...*C.char) { C.tbAlert(c[0], c[1]) }, title, msg) }
func confirm(title, msg, ok, cancel string) bool {
	r := 0
	with(func(c ...*C.char) { r = int(C.tbConfirm(c[0], c[1], c[2], c[3])) }, title, msg, ok, cancel)
	return r == 1
}
func openPath(p string)         { with(func(c ...*C.char) { C.tbOpen(c[0]) }, p) }
func takeJSON(p *C.char, v any) { json.Unmarshal([]byte(C.GoString(p)), v); C.free(unsafe.Pointer(p)) }

const (
	kAction = iota
	kCheck
	kSep
	kSub
	kLabel
)

var transitions = [][2]string{{"wipe", "Newsroom wipe"}, {"flap", "Split-flap"}, {"push", "Push"}, {"roll", "Roll"}, {"fade", "Fade"},
	{"-", ""}, // showpieces
	{"shatter", "Glass shatter"}, {"trivision", "Stadium tri-vision"}, {"glitch", "Glitch burst"}, {"pixels", "Pixel storm"},
	{"cube", "3D cube"}, {"hyperspace", "Hyperspace"}, {"sweep", "Light sweep"}, {"mosaic", "Mosaic card stunt"},
	{"curtain", "Curtain call"}, {"fireworks", "Fireworks"}}
var alertsMenu = [][2]string{{"news", "Breaking Kuwait news"}, {"btc", "Bitcoin moves"}, {"prayer", "Prayer times"}, {"aqi", "Air quality"}, {"meeting", "Meetings"}}

func buildMenu() {
	menuAdd("", "status", "Tickerbar", kLabel)
	menuAdd("", "", "", kSep)
	menuAdd("", "bars", "Bars", kSub)
	menuAdd("", "toggle-bar", "Hide Bars", kAction)
	menuAdd("", "reload", "Reload Bars", kAction)
	menuAdd("", "", "", kSep)

	menuAdd("", "displays", "Displays", kSub)
	buildMenuPanels()

	menuAdd("", "transition", "Transitions", kSub)
	for _, t := range transitions {
		if t[0] == "-" {
			menuAdd("transition", "", "", kSep)
			continue
		}
		menuAdd("transition", "tr:"+t[0], t[1], kCheck)
	}
	menuAdd("transition", "", "", kSep)
	menuAdd("transition", "tr-shuffle", "Shuffle (otherwise in turn)", kCheck)
	menuAdd("transition", "hourly-flap", "Split-flap on the Hour", kCheck)

	menuAdd("", "alerts", "Alerts", kSub)
	for _, a := range alertsMenu {
		menuAdd("alerts", "al:"+a[0], a[1], kCheck)
	}
	menuAdd("alerts", "", "", kSep)
	menuAdd("alerts", "al-test", "Show a Test Alert", kAction)
	menuAdd("", "", "", kSep)

	menuAdd("", "update", "Check for Updates…", kAction)
	menuAdd("", "login", "Open at Login", kCheck)
	menuAdd("", "folder", "Open Project Folder", kAction)
	menuAdd("", "config", "Edit config.json", kAction)
	menuAdd("", "", "", kSep)
	menuAdd("", "version", "Version "+version(), kLabel)
	menuAdd("", "quit", "Quit Tickerbar", kAction)
}

// the Displays menu: what every bar shows (or, when each bar has its own, a pointer to the Bars menu)
func buildMenuPanels() {
	with(func(c ...*C.char) { C.tbMenuClear(c[0]) }, "displays")
	if getSettings().PanelsPerBar {
		menuAdd("displays", "", "Each bar has its own — see Bars", kLabel)
		return
	}
	for _, id := range panelIDs() {
		menuAdd("displays", "panel:"+id, panelTitle(id), kCheck)
	}
	menuAdd("displays", "", "", kSep)
	menuAdd("displays", "panels-all", "Show All", kAction)
	showVisitorState()
}

// showVisitorState marks the displays that visitor bars leave out.
func showVisitorState() {
	if getSettings().PanelsPerBar {
		return
	}
	anyVisitor := false
	for _, key := range shownBars() {
		anyVisitor = anyVisitor || barVisitor(key)
	}
	allowed := visitorPanels()
	for _, id := range panelIDs() {
		t := panelTitle(id)
		if anyVisitor && !slices.Contains(allowed, id) {
			t += " — not on visitor bars"
		}
		menuSet("panel:"+id, t, true)
	}
}

//export goMenuClicked
func goMenuClicked(cid *C.char) {
	defer recovered("menu")
	id := C.GoString(cid)
	switch {
	case barsMenuClicked(id):
	case id == "toggle-bar":
		changeSettings(func(s *Settings) { s.BarsHidden = !s.BarsHidden })
		placeBars()
	case id == "reload":
		reloadBars()
	case strings.HasPrefix(id, "panel:"):
		changeSettings(func(s *Settings) { s.HiddenPanels = toggle(s.HiddenPanels, strings.TrimPrefix(id, "panel:")) })
		reloadBars()
	case id == "panels-all":
		changeSettings(func(s *Settings) { s.HiddenPanels = nil })
		reloadBars()
	case strings.HasPrefix(id, "tr:"):
		t := strings.TrimPrefix(id, "tr:")
		list := toggle(currentTransitions(), t)
		if len(list) == 0 {
			return // keep at least one style
		}
		changeSettings(func(s *Settings) { s.Transitions = list })
		reloadBars()
	case id == "tr-shuffle":
		changeSettings(func(s *Settings) { s.Shuffle = !s.Shuffle })
		reloadBars()
	case id == "hourly-flap":
		on := !hourlyFlapOn()
		changeSettings(func(s *Settings) { s.HourlyFlap = &on })
		reloadBars()
	case strings.HasPrefix(id, "al:"):
		changeSettings(func(s *Settings) { s.AlertsOff = toggle(s.AlertsOff, strings.TrimPrefix(id, "al:")) })
		reloadBars()
	case id == "al-test":
		for _, key := range shownBars() {
			with(func(c ...*C.char) { C.tbLoad(c[0], c[1]) }, key, barURL(key, "&breaking=test"))
		}
	case id == "update":
		go func() { defer recovered("update"); updateClicked() }()
	case id == "login":
		setLoginItem(!loginItemOn())
	case id == "folder":
		openPath(baseDir())
	case id == "config":
		openPath(configPath())
	case id == "quit":
		C.tbQuit()
	}
}

//export goMenuState
func goMenuState(cid *C.char) (state C.int) {
	defer func() {
		if r := recover(); r != nil {
			log.Printf("PANIC in menu state: %v", r)
			state = -1
		}
	}()
	id := C.GoString(cid)
	if v, ok := barsMenuState(id); ok {
		return v
	}
	s := getSettings()
	b := func(v bool) C.int {
		if v {
			return 1
		}
		return 0
	}
	switch {
	case strings.HasPrefix(id, "panel:"):
		return b(!slices.Contains(s.HiddenPanels, strings.TrimPrefix(id, "panel:")))
	case strings.HasPrefix(id, "tr:"):
		return b(slices.Contains(currentTransitions(), strings.TrimPrefix(id, "tr:")))
	case id == "tr-shuffle":
		return b(s.Shuffle)
	case id == "hourly-flap":
		return b(hourlyFlapOn())
	case strings.HasPrefix(id, "al:"):
		return b(!slices.Contains(s.AlertsOff, strings.TrimPrefix(id, "al:")))
	case id == "login":
		return b(loginItemOn())
	}
	return -1
}

// currentTransitions: the styles ticked in the menu, else config.json's transition.
func currentTransitions() []string {
	if t := getSettings().Transitions; len(t) > 0 {
		return t
	}
	if cfg, err := loadConfig(); err == nil {
		if len(cfg.Transitions) > 0 {
			return cfg.Transitions
		}
		if cfg.Transition != "" {
			return []string{cfg.Transition}
		}
	}
	return []string{"wipe"}
}

func hourlyFlapOn() bool {
	if h := getSettings().HourlyFlap; h != nil {
		return *h
	}
	cfg, err := loadConfig()
	return err != nil || cfg.HourlyFlap == nil || *cfg.HourlyFlap
}

//export goScreensChanged
func goScreensChanged() {
	defer recovered("screens changed")
	placeBars()
}

//export goDisplaysAsleep
func goDisplaysAsleep(asleep C.int) {
	displays.Lock()
	if displays.asleep && asleep == 0 {
		displays.since = time.Now()
	}
	displays.asleep = asleep != 0
	displays.Unlock()
}

//export goDidWake
func goDidWake() {
	defer recovered("wake")
	// widgets lose their live connections while the display sleeps: start the page fresh
	time.AfterFunc(3*time.Second, func() { placeBars(); reloadBars() })
}

// ---------- open at login ----------

const loginLabel = "com.tickerbar.app"

func loginPlist() string {
	home, _ := os.UserHomeDir()
	return filepath.Join(home, "Library", "LaunchAgents", loginLabel+".plist")
}

func appPath() string {
	exe, _ := os.Executable()
	if i := strings.Index(exe, ".app/"); i >= 0 {
		return exe[:i+4]
	}
	return exe
}

func loginItemOn() bool { _, err := os.Stat(loginPlist()); return err == nil }

func setLoginItem(on bool) {
	if !on {
		os.Remove(loginPlist()) // still loaded until you log out; it won't start at the next login
		return
	}
	writeFileAtomic(loginPlist(), []byte(loginPlistXML()))
}

// The login item runs Tickerbar's own program (not "open -a"), so launchd watches it: if it ever
// crashes it's started again; Quit (a clean exit) leaves it stopped.
func loginPlistXML() string {
	return fmt.Sprintf(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>%s</string>
  <key>ProgramArguments</key>
  <array><string>%s</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>ProcessType</key><string>Interactive</string>
</dict>
</plist>
`, loginLabel, filepath.Join(appPath(), "Contents", "MacOS", "Tickerbar"))
}

func underLaunchd() bool { return os.Getenv("XPC_SERVICE_NAME") == loginLabel }

func launchctl(args ...string) error {
	out, err := runFor(15*time.Second, "/bin/launchctl", args...)
	if err != nil {
		log.Printf("launchctl %s: %v %s", strings.Join(args, " "), err, out)
	}
	return err
}

func launchdRunning() bool {
	out, _ := runFor(5*time.Second, "/bin/launchctl", "print", "gui/"+fmt.Sprint(os.Getuid())+"/"+loginLabel)
	return strings.Contains(string(out), "pid = ")
}

// handOffToLaunchd: when Open at Login is on but this copy wasn't started by launchd (opened by
// hand, or after an update), start the launchd copy, which can be brought back after a crash, and
// step aside. True when the hand-off happened. Also brings an older login item up to date.
func handOffToLaunchd() bool {
	if underLaunchd() || !loginItemOn() || !strings.HasSuffix(appPath(), ".app") {
		return false
	}
	if old, _ := os.ReadFile(loginPlist()); string(old) != loginPlistXML() {
		setLoginItem(true)
	}
	domain := "gui/" + fmt.Sprint(os.Getuid())
	runFor(15*time.Second, "/bin/launchctl", "bootout", domain+"/"+loginLabel) // so the current plist is the one loaded (fails quietly when none is)
	if launchctl("bootstrap", domain, loginPlist()) != nil {
		return false
	}
	for i := 0; i < 20; i++ { // it waits for us (oneCopy) once it's up
		if launchdRunning() {
			log.Printf("handing over to the launchd copy, which restarts after a crash")
			return true
		}
		time.Sleep(250 * time.Millisecond)
	}
	return false
}

// oneCopy: if another Tickerbar is running, wait up to 15 seconds for it to finish (an update or
// hand-off in progress), then give up quietly rather than run two bars on top of each other.
func oneCopy() {
	for i := 0; i < 60; i++ {
		if C.tbOtherInstance() == 0 {
			return
		}
		time.Sleep(250 * time.Millisecond)
	}
	log.Printf("another Tickerbar is running (pid %d); quitting", int(C.tbOtherInstance()))
	os.Exit(0)
}

// configWatch: tell you once when config.json stops parsing (the bar keeps the last good version),
// and reload the bars when it's fixed.
func configWatch() {
	last := ""
	for {
		if p := configProblem(); p != last {
			if p != "" {
				alert("config.json has a mistake", p+"\n\nThe bars keep using the last version that worked until it's fixed.")
			} else if last != "" {
				log.Printf("config.json is fine again")
				reloadBars()
			}
			last = p
		}
		time.Sleep(15 * time.Second)
	}
}

// ---------- retire the old Brave + launchd setup ----------

func retireLegacy() {
	home, _ := os.UserHomeDir()
	uid := fmt.Sprint(os.Getuid())
	for _, label := range []string{"com.tickerbar", "com.tickerbar.watchdog", "com.tickerbar.weekly"} {
		p := filepath.Join(home, "Library", "LaunchAgents", label+".plist")
		if _, err := os.Stat(p); err == nil {
			exec.Command("/bin/launchctl", "bootout", "gui/"+uid+"/"+label).Run()
			os.Remove(p)
			log.Printf("removed old launchd job %s", label)
		}
	}
	exec.Command("/usr/bin/pkill", "-f", "user-data-dir="+filepath.Join(home, ".tickerbar-brave-profile")).Run()
	exec.Command("/usr/bin/pkill", "-f", "tickerbar serve").Run()
	exec.Command("/usr/bin/pkill", "-f", "Tickerbar Helper.app/Contents/MacOS").Run()
}

// ---------- background jobs ----------

func pollAgenda() {
	for {
		var m map[string]any
		takeJSON(C.tbAgendaJSON(), &m)
		if m != nil {
			agendaC.set(m)
			checkMeeting(m)
		}
		time.Sleep(60 * time.Second)
	}
}

func pollMusic() {
	for {
		var m map[string]any
		takeJSON(C.tbMusicJSON(), &m)
		if m != nil {
			musicC.set(m)
		}
		time.Sleep(2 * time.Second)
	}
}

// the weekly crypto re-rank: Sundays from 12:00, once per week
func weeklyLists() {
	for {
		now := time.Now()
		y, w := now.ISOWeek()
		week := fmt.Sprintf("%d-W%02d", y, w)
		if now.Weekday() == time.Sunday && now.Hour() >= 12 && getSettings().ListsRefreshed != week {
			if err := updateLists(); err != nil {
				log.Printf("weekly lists: %v", err)
			} else {
				changeSettings(func(s *Settings) { s.ListsRefreshed = week })
				reloadBars()
			}
		}
		time.Sleep(30 * time.Minute)
	}
}

func runServer() {
	for i := 0; ; i++ {
		err := serve()
		log.Printf("server: %v (retrying)", err)
		time.Sleep(time.Duration(min(i+1, 10)) * time.Second)
	}
}

func waitForServer() {
	for i := 0; i < 40; i++ {
		if r, err := http.Get(barBase + "config.json"); err == nil {
			r.Body.Close()
			return
		}
		time.Sleep(250 * time.Millisecond)
	}
}

func runApp() {
	openLog()
	log.Printf("Tickerbar %s starting, project folder %s", version(), baseDir())
	displays.since = time.Now()
	stopOnSignal()
	oneCopy()
	if handOffToLaunchd() {
		os.Exit(0)
	}

	first := !settingsExist()
	retireLegacy()
	safeGo("server", runServer)

	icon := menuBarIcon()
	C.tbInit(unsafe.Pointer(&icon[0]), C.int(len(icon)), C.double(menuIconW), C.double(menuIconH))
	buildMenu()
	if first {
		setLoginItem(true)                                      // a fresh install opens at login unless you turn it off
		changeSettings(func(s *Settings) { s.MultiBar = true }) // nothing to carry over: ask about every bar
	}
	C.tbRequestEventKit()
	safeGo("calendar", pollAgenda)
	safeGo("now playing", pollMusic)
	safeGo("weekly lists", weeklyLists)
	safeGo("update check", updateChecker)
	safeGo("bar watchdog", watchdog)
	safeGo("config check", configWatch)
	go func() {
		defer recovered("first placement")
		waitForServer()
		placeBars()
	}()
	C.tbRun()
}
