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

const barURL = "http://127.0.0.1:8787/"

var currentScreen string // the display the bar is on ("" when none)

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
	menuAdd("", "toggle-bar", "Hide Bar", kAction)
	menuAdd("", "visitor", "Visitor Mode — hide private info", kCheck)
	menuAdd("", "reload", "Reload Bar", kAction)
	menuAdd("", "", "", kSep)

	menuAdd("", "displays", "Displays", kSub)
	for _, id := range panelIDs() {
		title := panelTitles[id]
		if title == "" {
			title = id
		}
		menuAdd("displays", "panel:"+id, title, kCheck)
	}
	menuAdd("displays", "", "", kSep)
	menuAdd("displays", "panels-all", "Show All", kAction)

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

	menuAdd("", "screens", "Show On", kSub)
	buildScreenMenu()
	menuAdd("", "", "", kSep)
	showVisitorState()

	menuAdd("", "update", "Check for Updates…", kAction)
	menuAdd("", "login", "Open at Login", kCheck)
	menuAdd("", "folder", "Open Project Folder", kAction)
	menuAdd("", "config", "Edit config.json", kAction)
	menuAdd("", "", "", kSep)
	menuAdd("", "version", "Version "+version(), kLabel)
	menuAdd("", "quit", "Quit Tickerbar", kAction)
}

type screenInfo struct {
	Name string  `json:"name"`
	Main bool    `json:"main"`
	W    float64 `json:"w"`
	H    float64 `json:"h"`
}

func screens() []screenInfo {
	var out []screenInfo
	takeJSON(C.tbScreens(), &out)
	return out
}

func buildScreenMenu() {
	with(func(c ...*C.char) { C.tbMenuClear(c[0]) }, "screens")
	menuAdd("screens", "scr:", "Automatic (LC0801 or the widest other screen)", kCheck)
	menuAdd("screens", "", "", kSep)
	for _, s := range screens() {
		menuAdd("screens", "scr:"+s.Name, fmt.Sprintf("%s — %.0f×%.0f", s.Name, s.W, s.H), kCheck)
	}
}

// pickScreen: the chosen display, else one named like the bar (config display_name, default
// LC0801), else the widest screen that isn't the main one.
func pickScreen() string {
	all := screens()
	s := getSettings()
	if s.Screen != "" {
		for _, sc := range all {
			if sc.Name == s.Screen {
				return sc.Name
			}
		}
	}
	want := "LC0801"
	if cfg, err := loadConfig(); err == nil && cfg.DisplayName != "" {
		want = cfg.DisplayName
	}
	for _, sc := range all {
		if strings.Contains(sc.Name, want) {
			return sc.Name
		}
	}
	best, ratio := "", 0.0
	for _, sc := range all {
		if !sc.Main && sc.H > 0 && sc.W/sc.H > ratio {
			best, ratio = sc.Name, sc.W/sc.H
		}
	}
	return best
}

func placeBar() {
	s := getSettings()
	currentScreen = pickScreen()
	switch {
	case s.BarHidden:
		C.tbHideBar()
		menuSet("status", "Bar hidden", false)
		menuSet("toggle-bar", "Show Bar", true)
	case currentScreen == "":
		C.tbHideBar()
		menuSet("status", "Bar display not connected", false)
		menuSet("toggle-bar", "Hide Bar", true)
	default:
		with(func(c ...*C.char) { C.tbShowBar(c[0], c[1]) }, barURL, currentScreen)
		status := "Showing on " + currentScreen
		if visitorMode() {
			status += " · Visitor Mode"
		}
		menuSet("status", status, false)
		menuSet("toggle-bar", "Hide Bar", true)
	}
}

func reloadBar() { C.tbReload() }

// showVisitorState greys out the private displays in the menu while visitor mode is on.
func showVisitorState() {
	on := visitorMode()
	allowed := visitorPanels()
	for _, id := range panelIDs() {
		title := panelTitles[id]
		if title == "" {
			title = id
		}
		hidden := on && !slices.Contains(allowed, id)
		if hidden {
			title += " — not shown to visitors"
		}
		menuSet("panel:"+id, title, !hidden)
	}
	menuSet("visitor", "", getSettings().VisitorMode || !on) // forced on by config.json: can't untick here
	if currentScreen != "" {
		placeBar()
	}
}

//export goMenuClicked
func goMenuClicked(cid *C.char) {
	id := C.GoString(cid)
	switch {
	case id == "toggle-bar":
		changeSettings(func(s *Settings) { s.BarHidden = !s.BarHidden })
		placeBar()
	case id == "reload":
		reloadBar()
	case id == "visitor":
		changeSettings(func(s *Settings) { s.VisitorMode = !s.VisitorMode })
		showVisitorState()
		reloadBar()
	case strings.HasPrefix(id, "panel:"):
		changeSettings(func(s *Settings) { s.HiddenPanels = toggle(s.HiddenPanels, strings.TrimPrefix(id, "panel:")) })
		reloadBar()
	case id == "panels-all":
		changeSettings(func(s *Settings) { s.HiddenPanels = nil })
		reloadBar()
	case strings.HasPrefix(id, "tr:"):
		t := strings.TrimPrefix(id, "tr:")
		list := toggle(currentTransitions(), t)
		if len(list) == 0 {
			return // keep at least one style
		}
		changeSettings(func(s *Settings) { s.Transitions = list })
		reloadBar()
	case id == "tr-shuffle":
		changeSettings(func(s *Settings) { s.Shuffle = !s.Shuffle })
		reloadBar()
	case id == "hourly-flap":
		on := !hourlyFlapOn()
		changeSettings(func(s *Settings) { s.HourlyFlap = &on })
		reloadBar()
	case strings.HasPrefix(id, "al:"):
		changeSettings(func(s *Settings) { s.AlertsOff = toggle(s.AlertsOff, strings.TrimPrefix(id, "al:")) })
		reloadBar()
	case id == "al-test":
		with(func(c ...*C.char) { C.tbLoad(c[0]) }, barURL+"?breaking=test")
	case strings.HasPrefix(id, "scr:"):
		changeSettings(func(s *Settings) { s.Screen = strings.TrimPrefix(id, "scr:") })
		placeBar()
	case id == "update":
		go updateClicked()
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
func goMenuState(cid *C.char) C.int {
	id := C.GoString(cid)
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
	case strings.HasPrefix(id, "scr:"):
		return b(strings.TrimPrefix(id, "scr:") == s.Screen)
	case id == "login":
		return b(loginItemOn())
	case id == "visitor":
		return b(visitorMode())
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
	buildScreenMenu()
	placeBar()
}

//export goDidWake
func goDidWake() {
	// widgets lose their live connections while the display sleeps: start the page fresh
	time.AfterFunc(3*time.Second, func() { placeBar(); reloadBar() })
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
		os.Remove(loginPlist())
		return
	}
	plist := fmt.Sprintf(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>%s</string>
  <key>ProgramArguments</key>
  <array><string>/usr/bin/open</string><string>-a</string><string>%s</string></array>
  <key>RunAtLoad</key><true/>
</dict>
</plist>
`, loginLabel, appPath())
	os.MkdirAll(filepath.Dir(loginPlist()), 0o755)
	os.WriteFile(loginPlist(), []byte(plist), 0o644)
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
				reloadBar()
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
		if r, err := http.Get(barURL + "config.json"); err == nil {
			r.Body.Close()
			return
		}
		time.Sleep(250 * time.Millisecond)
	}
}

func runApp() {
	logTo := filepath.Join(filepath.Dir(settingsPath()), "tickerbar.log")
	os.MkdirAll(filepath.Dir(logTo), 0o755)
	if f, err := os.OpenFile(logTo, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644); err == nil {
		log.SetOutput(f)
	}
	log.Printf("Tickerbar %s starting, project folder %s", version(), baseDir())

	first := !settingsExist()
	retireLegacy()
	go runServer()

	icon := menuBarIcon()
	C.tbInit(unsafe.Pointer(&icon[0]), C.int(len(icon)), C.double(menuIconW), C.double(menuIconH))
	buildMenu()
	if first {
		setLoginItem(true) // a fresh install opens at login unless you turn it off
		changeSettings(func(s *Settings) {})
	}
	C.tbRequestEventKit()
	go pollAgenda()
	go pollMusic()
	go weeklyLists()
	go updateChecker()
	go func() { waitForServer(); placeBar() }()
	C.tbRun()
}
