package main

// Keeping the bar on screen when things go wrong: background jobs that restart after a panic,
// files written so a crash can't leave them half-written, a last good config.json to fall back on
// when the file has a typo, a capped log, and a watchdog that reloads a bar whose page stopped.

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime/debug"
	"sync"
	"syscall"
	"time"
)

// stopOnSignal: pkill, stop.sh, install.sh and logging out send SIGTERM. That's a deliberate stop, so
// exit cleanly — launchd only starts Tickerbar again after a real crash.
func stopOnSignal() {
	c := make(chan os.Signal, 1)
	signal.Notify(c, syscall.SIGTERM, syscall.SIGINT, syscall.SIGHUP)
	go func() {
		s := <-c
		log.Printf("stopping (%v)", s)
		os.Exit(0)
	}()
}

// recovered logs a panic instead of letting it take the app down. Use as: defer recovered("name")
func recovered(name string) {
	if r := recover(); r != nil {
		log.Printf("PANIC in %s: %v\n%s", name, r, debug.Stack())
	}
}

// safeGo runs fn in the background and starts it again if it panics or returns.
func safeGo(name string, fn func()) {
	go func() {
		for i := 0; ; i++ {
			func() {
				defer recovered(name)
				fn()
			}()
			log.Printf("%s stopped; restarting", name)
			time.Sleep(time.Duration(min(i+1, 30)) * 2 * time.Second)
		}
	}()
}

// writeFileAtomic writes to a temporary file and renames it into place, so the file is always
// either the old version or the new one, never a half-written mix.
func writeFileAtomic(path string, data []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), "."+filepath.Base(path)+".*")
	if err != nil {
		return err
	}
	_, werr := tmp.Write(data)
	serr := tmp.Sync()
	cerr := tmp.Close()
	if werr != nil || serr != nil || cerr != nil {
		os.Remove(tmp.Name())
		return fmt.Errorf("writing %s: %v %v %v", path, werr, serr, cerr)
	}
	os.Chmod(tmp.Name(), 0o644)
	return os.Rename(tmp.Name(), path)
}

// runFor runs a command with a time limit, so a hung tool can't stall the job that called it.
func runFor(d time.Duration, name string, args ...string) ([]byte, error) {
	ctx, cancel := context.WithTimeout(context.Background(), d)
	defer cancel()
	return exec.CommandContext(ctx, name, args...).Output()
}

// ---------- config.json with a fallback ----------

var goodConfig struct {
	sync.Mutex
	data   []byte // the last version that parsed
	broken string // why the file on disk doesn't parse ("" when it does)
}

func lastGoodPath() string {
	return filepath.Join(filepath.Dir(settingsPath()), "config.last-good.json")
}

// configData returns config.json, or the last version that parsed when the file is broken or
// missing, so a typo while editing never blanks the bar.
func configData() ([]byte, error) {
	data, err := os.ReadFile(configPath())
	var probe map[string]any
	if err == nil {
		err = json.Unmarshal(data, &probe)
		if se, ok := err.(*json.SyntaxError); ok {
			line := bytes.Count(data[:min(int(se.Offset), len(data))], []byte("\n")) + 1
			err = fmt.Errorf("line %d: %v", line, se)
		}
	}
	goodConfig.Lock()
	defer goodConfig.Unlock()
	if err == nil {
		goodConfig.broken = ""
		if !bytes.Equal(data, goodConfig.data) {
			goodConfig.data = data
			go writeFileAtomic(lastGoodPath(), data)
		}
		return data, nil
	}
	if goodConfig.broken != err.Error() {
		log.Printf("config.json: %v — using the last version that worked", err)
	}
	goodConfig.broken = err.Error()
	if goodConfig.data == nil {
		if saved, rerr := os.ReadFile(lastGoodPath()); rerr == nil && json.Unmarshal(saved, &probe) == nil {
			goodConfig.data = saved
		}
	}
	if goodConfig.data == nil {
		return nil, err
	}
	return goodConfig.data, nil
}

// configProblem: why config.json doesn't parse, or "".
func configProblem() string {
	configData()
	goodConfig.Lock()
	defer goodConfig.Unlock()
	return goodConfig.broken
}

// ---------- the log ----------

// openLog appends to tickerbar.log, moving a log over 5 MB aside first (one old copy is kept).
func openLog() {
	logTo := filepath.Join(filepath.Dir(settingsPath()), "tickerbar.log")
	os.MkdirAll(filepath.Dir(logTo), 0o755)
	if st, err := os.Stat(logTo); err == nil && st.Size() > 5<<20 {
		os.Rename(logTo, logTo+".1")
	}
	if f, err := os.OpenFile(logTo, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644); err == nil {
		log.SetOutput(f)
	}
}

// ---------- heartbeats from the bars' pages ----------

var beats struct {
	sync.Mutex
	at map[string]time.Time
}

// /alive?bar=<key>: each bar's page calls this every 20 seconds while its rotation runs.
func aliveHandler(w http.ResponseWriter, r *http.Request) {
	if k, ok := requestBar(r); ok {
		beats.Lock()
		if beats.at == nil {
			beats.at = map[string]time.Time{}
		}
		beats.at[k] = time.Now()
		beats.Unlock()
	}
	w.WriteHeader(http.StatusNoContent)
}

func lastBeat(key string) time.Time {
	beats.Lock()
	defer beats.Unlock()
	return beats.at[key]
}

// ---------- the bar watchdog ----------

var displays struct {
	sync.Mutex
	asleep bool
	since  time.Time // when they last woke (or the app started)
}

func displaysAwakeFor() time.Duration {
	displays.Lock()
	defer displays.Unlock()
	if displays.asleep {
		return 0
	}
	return time.Since(displays.since)
}

// loaded[key]: when that bar's page was last (re)loaded; tries[key]: recoveries since its last heartbeat
var watch = struct {
	sync.Mutex
	loaded map[string]time.Time
	tries  map[string]int
	last   map[string]time.Time
}{loaded: map[string]time.Time{}, tries: map[string]int{}, last: map[string]time.Time{}}

func markLoaded(key string) {
	watch.Lock()
	watch.loaded[key] = time.Now()
	watch.Unlock()
}

// watchdog: a bar whose page hasn't checked in for 100 seconds while the displays are awake is
// reloaded; if that doesn't bring it back, its web view is rebuilt from scratch. After three tries
// it waits 10 minutes between attempts, so a page that keeps failing doesn't flicker.
func watchdog() {
	for {
		time.Sleep(30 * time.Second)
		if displaysAwakeFor() < 2*time.Minute { // pages are throttled while asleep; give them time to wake
			continue
		}
		for _, key := range shownBars() {
			watch.Lock()
			seen := lastBeat(key)
			if seen.Before(watch.loaded[key]) {
				seen = watch.loaded[key]
			}
			if lastBeat(key).After(watch.last[key]) {
				watch.tries[key] = 0 // it checked in since the last recovery
			}
			n, last := watch.tries[key], watch.last[key]
			stale := time.Since(seen) > 100*time.Second
			wait := n >= 3 && time.Since(last) < 10*time.Minute
			if stale && !wait {
				watch.tries[key] = n + 1
				watch.last[key] = time.Now()
			}
			watch.Unlock()
			if !stale || wait {
				continue
			}
			if n%2 == 0 {
				log.Printf("watchdog: bar %s silent for %s — reloading", key, time.Since(seen).Round(time.Second))
				reloadBar(key)
			} else {
				log.Printf("watchdog: bar %s still silent — rebuilding its window", key)
				recreateBar(key)
			}
		}
	}
}
