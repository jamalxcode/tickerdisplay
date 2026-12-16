package main

// Several bars on one Mac. Each bar display is recognised by a key that stays with it (vendor,
// model and serial from macOS, plus its place among identical twins), gets a number and a name,
// and is either for you ("mine"), for visitors, or not used. A bar you haven't seen before starts
// as a visitor bar and Tickerbar asks what it's for. Each bar's page carries its key (?bar=…), so
// the server can refuse private data to visitor bars one by one.

/*
#include "app.h"
*/
import "C"

import (
	"fmt"
	"log"
	"net/http"
	"net/url"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"
	"unsafe"
)

type Bar struct {
	Num          int      `json:"num"`
	Name         string   `json:"name,omitempty"` // "" = "Bar <num>"
	Role         string   `json:"role"`           // mine | visitor | off
	Hidden       bool     `json:"hidden,omitempty"`
	HiddenPanels []string `json:"hidden_panels,omitempty"` // when each bar has its own displays
	Added        bool     `json:"added,omitempty"`         // an ordinary screen you chose to use as a bar
	Screen       string   `json:"screen,omitempty"`        // its name in macOS, last time it was seen
}

const (
	roleMine    = "mine"
	roleVisitor = "visitor"
	roleOff     = "off"
)

var roleTitles = map[string]string{roleMine: "Me", roleVisitor: "Visitors", roleOff: "Not used"}

func (b Bar) title() string {
	if b.Name != "" {
		return b.Name
	}
	return fmt.Sprintf("Bar %d", b.Num)
}

type screenInfo struct {
	Key  string  `json:"key"`
	Name string  `json:"name"`
	Main bool    `json:"main"`
	X    float64 `json:"x"`
	Y    float64 `json:"y"`
	W    float64 `json:"w"`
	H    float64 `json:"h"`
}

func screens() []screenInfo {
	var out []screenInfo
	takeJSON(C.tbScreens(), &out)
	sort.Slice(out, func(i, j int) bool { return out[i].X < out[j].X })
	return out
}

// looksLikeBar: a very wide screen that isn't the main one, or one named like the bar.
func looksLikeBar(sc screenInfo) bool {
	want := "LC0801"
	if cfg, err := loadConfig(); err == nil && cfg.DisplayName != "" {
		want = cfg.DisplayName
	}
	return strings.Contains(sc.Name, want) || (!sc.Main && sc.H > 0 && sc.W/sc.H >= 2.5)
}

func freeNum(bars map[string]Bar) int {
	for n := 1; ; n++ {
		used := false
		for _, b := range bars {
			used = used || b.Num == n
		}
		if !used {
			return n
		}
	}
}

// ---------- which bar is asking (for the server) ----------

// requestBar: the bar key in ?bar=, or in the page address the request came from.
func requestBar(r *http.Request) (string, bool) {
	if k := r.URL.Query().Get("bar"); k != "" {
		return k, true
	}
	if ref, err := url.Parse(r.Referer()); err == nil {
		if k := ref.Query().Get("bar"); k != "" {
			return k, true
		}
	}
	return "", false
}

// barVisitor: should this bar hide private information right now?
func barVisitor(key string) bool {
	if cfg, err := loadConfig(); err == nil && cfg.VisitorMode {
		return true // config.json forces it everywhere
	}
	b, ok := getSettings().Bars[key]
	if !ok {
		return true // a bar we don't know: safe side
	}
	return b.Role != roleMine || meetingSwitched()
}

// a request from outside a bar (a browser on this Mac) only hides private data when config.json says so
func requestVisitor(r *http.Request) bool {
	if k, ok := requestBar(r); ok {
		return barVisitor(k)
	}
	cfg, err := loadConfig()
	return err == nil && cfg.VisitorMode
}

// ---------- meeting switch ----------

var meeting struct {
	sync.Mutex
	on bool
}

func meetingSwitched() bool {
	if !getSettings().MeetingSwitch {
		return false
	}
	meeting.Lock()
	defer meeting.Unlock()
	return meeting.on
}

// checkMeeting looks for a meeting with guests happening now; when that changes, your own bars reload.
func checkMeeting(agenda map[string]any) {
	now := false
	evs, _ := agenda["events"].([]any)
	for _, e := range evs {
		m, _ := e.(map[string]any)
		if m == nil || m["all_day"] == true {
			continue
		}
		g, _ := m["guests"].(float64)
		start, err1 := time.Parse(time.RFC3339, fmt.Sprint(m["start"]))
		end, err2 := time.Parse(time.RFC3339, fmt.Sprint(m["end"]))
		if g > 0 && err1 == nil && err2 == nil && time.Now().After(start) && time.Now().Before(end) {
			now = true
		}
	}
	meeting.Lock()
	changed := meeting.on != now
	meeting.on = now
	meeting.Unlock()
	if changed && getSettings().MeetingSwitch {
		log.Printf("meeting with guests: %v", now)
		for key, b := range getSettings().Bars {
			if b.Role == roleMine {
				reloadBar(key)
			}
		}
		showStatus()
	}
}

// ---------- finding the bars ----------

// bars with a window up, and bars being asked about (touched from menu clicks and from goroutines)
var barState = struct {
	sync.Mutex
	shown, asking map[string]bool
}{shown: map[string]bool{}, asking: map[string]bool{}}

func flag(m map[string]bool, key string, v bool) (was bool) {
	barState.Lock()
	defer barState.Unlock()
	was = m[key]
	if v {
		m[key] = true
	} else {
		delete(m, key)
	}
	return was
}

func shownBars() []string {
	barState.Lock()
	defer barState.Unlock()
	var out []string
	for k := range barState.shown {
		out = append(out, k)
	}
	return out
}

// placeBars shows a window on every bar in use, adopting new bars as visitor bars and asking about them.
func placeBars() {
	all := screens()
	var newKeys []string
	changeSettings(func(st *Settings) {
		if st.Bars == nil {
			st.Bars = map[string]Bar{}
		}
		for _, sc := range all {
			b, known := st.Bars[sc.Key]
			if known {
				b.Screen = sc.Name
				st.Bars[sc.Key] = b
				continue
			}
			legacy := !st.MultiBar && st.Screen != "" && sc.Name == st.Screen // the screen picked in the old Show On menu
			if !looksLikeBar(sc) && !legacy {
				continue
			}
			b = Bar{Num: freeNum(st.Bars), Role: roleVisitor, Screen: sc.Name}
			if !st.MultiBar { // the first bar after updating keeps the choices you had for your one bar
				b.Role, b.Hidden = roleMine, st.BarHidden
				if st.VisitorMode {
					b.Role = roleVisitor
				}
				st.MultiBar, st.BarHidden, st.VisitorMode = true, false, false
			} else {
				newKeys = append(newKeys, sc.Key)
			}
			st.Bars[sc.Key] = b
		}
	})
	s := getSettings()
	connected := map[string]bool{}
	for _, sc := range all {
		connected[sc.Key] = true
	}
	for key, b := range s.Bars {
		if connected[key] && b.Role != roleOff && !b.Hidden && !s.BarsHidden {
			if !flag(barState.shown, key, true) {
				markLoaded(key) // newly shown: its page starts loading now
			}
			with(func(c ...*C.char) { C.tbShowBar(c[0], c[1]) }, key, barURL(key, ""))
		} else if flag(barState.shown, key, false) {
			with(func(c ...*C.char) { C.tbHideBar(c[0]) }, key)
		}
	}
	buildBarsMenu()
	showStatus()
	for _, key := range newKeys {
		if !flag(barState.asking, key, true) {
			go askAbout(key)
		}
	}
}

func barURL(key, extra string) string {
	return barBase + "?bar=" + url.QueryEscape(key) + extra
}

// askAbout: "a new bar is connected — who is it for?" while the bar shows its number.
func askAbout(key string) {
	defer recovered("new bar question")
	defer flag(barState.asking, key, false)
	b := getSettings().Bars[key]
	go func() { // the page may still be loading: show the number a few times
		for _, d := range []int{0, 2, 5} {
			time.Sleep(time.Duration(d) * time.Second)
			barState.Lock()
			still := barState.asking[key]
			barState.Unlock()
			if still {
				identify(key, 30)
			}
		}
	}()
	msg := fmt.Sprintf("%s (%s) is showing its number now. Until you choose, it hides private information.", b.title(), b.Screen)
	var r C.int
	with(func(c ...*C.char) { r = C.tbChoose(c[0], c[1], c[2], c[3], c[4]) }, "A new bar is connected. Who is it for?", msg, "Visitors", "Me", "Don't Use")
	role := map[C.int]string{1: roleVisitor, 2: roleMine, 3: roleOff}[r]
	if role == "" {
		role = roleVisitor
	}
	setRole(key, role)
	identify(key, 0)
}

func setRole(key, role string) {
	changeSettings(func(s *Settings) {
		b := s.Bars[key]
		b.Role = role
		s.Bars[key] = b
	})
	placeBars()
	reloadBar(key)
}

// identify shows each bar's number, name and role across the bar for a few seconds (0 takes it away).
func identify(key string, seconds int) {
	js := fmt.Sprintf("TB.identify && TB.identify(%d)", seconds)
	with(func(c ...*C.char) { C.tbEval(c[0], c[1]) }, key, js)
}

func reloadBar(key string) {
	if key == "" {
		for _, k := range shownBars() {
			markLoaded(k)
		}
	} else {
		markLoaded(key)
	}
	with(func(c ...*C.char) { C.tbReload(c[0]) }, key)
}
func reloadBars() { reloadBar("") }

// recreateBar throws the bar's window and page away and shows it afresh.
func recreateBar(key string) {
	with(func(c ...*C.char) { C.tbRecreateBar(c[0]) }, key)
	flag(barState.shown, key, false)
	placeBars()
}

// ---------- menu ----------

// the bars, left to right
func orderedBars() []string {
	s := getSettings()
	pos := map[string]float64{}
	for _, sc := range screens() {
		pos[sc.Key] = sc.X
	}
	var keys []string
	for k := range s.Bars {
		keys = append(keys, k)
	}
	sort.Slice(keys, func(i, j int) bool {
		pi, iok := pos[keys[i]]
		pj, jok := pos[keys[j]]
		if iok != jok {
			return iok // connected ones first
		}
		if pi != pj {
			return pi < pj
		}
		return s.Bars[keys[i]].Num < s.Bars[keys[j]].Num
	})
	return keys
}

func buildBarsMenu() {
	with(func(c ...*C.char) { C.tbMenuClear(c[0]) }, "bars")
	s := getSettings()
	connected := map[string]screenInfo{}
	all := screens()
	for _, sc := range all {
		connected[sc.Key] = sc
	}
	keys := orderedBars()
	if len(keys) == 0 {
		menuAdd("bars", "", "No bar display found", kLabel)
	}
	for _, key := range keys {
		b := s.Bars[key]
		sc, on := connected[key]
		icon := "🔒"
		if b.Role == roleVisitor {
			icon = "👁"
		} else if b.Role == roleOff {
			icon = "○"
		}
		title := fmt.Sprintf("%s %s — %s", icon, b.title(), roleTitles[b.Role])
		if !on {
			title += " (not connected)"
		}
		sub := "bar|" + key
		menuAdd("bars", sub, title, kSub)
		where := b.Screen
		if on {
			where = fmt.Sprintf("%s · %.0f×%.0f · %s", sc.Name, sc.W, sc.H, placeOf(sc, all))
		}
		menuAdd(sub, "", where, kLabel)
		menuAdd(sub, "", "", kSep)
		menuAdd(sub, "role|"+roleMine+"|"+key, "For Me 🔒", kCheck)
		menuAdd(sub, "role|"+roleVisitor+"|"+key, "For Visitors 👁 — hide private info", kCheck)
		menuAdd(sub, "role|"+roleOff+"|"+key, "Don't Use", kCheck)
		menuAdd(sub, "", "", kSep)
		if s.PanelsPerBar {
			dsub := "bdisp|" + key
			menuAdd(sub, dsub, "Displays on This Bar", kSub)
			for _, id := range panelIDs() {
				menuAdd(dsub, "bpanel|"+key+"|"+id, panelTitle(id), kCheck)
			}
			menuAdd(dsub, "", "", kSep)
			menuAdd(dsub, "bpanels-all|"+key, "Show All", kAction)
			showBarPanelState(key)
		}
		menuAdd(sub, "bhide|"+key, "Hide This Bar", kCheck)
		menuAdd(sub, "bname|"+key, "Rename…", kAction)
		menuAdd(sub, "bident|"+key, "Show Its Number", kAction)
		if !on || b.Added {
			menuAdd(sub, "bforget|"+key, "Forget This Bar", kAction)
		}
	}
	menuAdd("bars", "", "", kSep)
	menuAdd("bars", "identify", "Identify Bars", kAction)
	menuAdd("bars", "same", "Same Displays on Every Bar", kCheck)
	menuAdd("bars", "meetsw", "Visitor Mode During Meetings with Guests", kCheck)
	menuAdd("bars", "", "", kSep)
	menuAdd("bars", "others", "Use Another Screen as a Bar", kSub)
	n := 0
	for _, sc := range all {
		if _, known := s.Bars[sc.Key]; known {
			continue
		}
		menuAdd("others", "add|"+sc.Key, fmt.Sprintf("%s — %.0f×%.0f", sc.Name, sc.W, sc.H), kAction)
		n++
	}
	if n == 0 {
		menuAdd("others", "", "Every screen is already listed", kLabel)
	}
}

func placeOf(sc screenInfo, all []screenInfo) string {
	for _, m := range all {
		if m.Main {
			switch {
			case sc.Main:
				return "main screen"
			case sc.Y >= m.Y+m.H:
				return "above the main screen"
			case sc.Y+sc.H <= m.Y:
				return "below the main screen"
			case sc.X < m.X:
				return "left of the main screen"
			default:
				return "right of the main screen"
			}
		}
	}
	return ""
}

func panelTitle(id string) string {
	if t := panelTitles[id]; t != "" {
		return t
	}
	return id
}

// on a visitor bar, the displays visitors don't see are greyed out
func showBarPanelState(key string) {
	vis := barVisitor(key)
	allowed := visitorPanels()
	for _, id := range panelIDs() {
		hidden := vis && !slices.Contains(allowed, id)
		t := panelTitle(id)
		if hidden {
			t += " — not shown to visitors"
		}
		menuSet("bpanel|"+key+"|"+id, t, !hidden)
	}
}

func showStatus() {
	s := getSettings()
	connected := map[string]bool{}
	for _, sc := range screens() {
		connected[sc.Key] = true
	}
	var parts []string
	for _, key := range orderedBars() {
		b := s.Bars[key]
		if !connected[key] || b.Role == roleOff {
			continue
		}
		role := roleTitles[b.Role]
		if b.Role == roleMine && meetingSwitched() {
			role = "Visitors (meeting)"
		}
		if b.Hidden || s.BarsHidden {
			role += ", hidden"
		}
		parts = append(parts, fmt.Sprintf("%s: %s", b.title(), role))
	}
	status := "No bar connected"
	if len(parts) > 0 {
		status = strings.Join(parts, " · ")
	}
	menuSet("status", status, false)
	if s.BarsHidden {
		menuSet("toggle-bar", "Show Bars", true)
	} else {
		menuSet("toggle-bar", "Hide Bars", true)
	}
	showVisitorState()
}

// handles the Bars menu; false when the id isn't one of these
func barsMenuClicked(id string) bool {
	parts := strings.SplitN(id, "|", 3)
	switch parts[0] {
	case "role":
		setRole(parts[2], parts[1])
	case "bhide":
		changeSettings(func(s *Settings) { b := s.Bars[parts[1]]; b.Hidden = !b.Hidden; s.Bars[parts[1]] = b })
		placeBars()
	case "bname":
		key := parts[1]
		b := getSettings().Bars[key]
		var out *C.char
		with(func(c ...*C.char) { out = C.tbAsk(c[0], c[1], c[2]) }, "Rename "+b.title(), "For example “Mine” or “Visitors”. Leave empty for “Bar "+fmt.Sprint(b.Num)+"”.", b.Name)
		if out == nil {
			return true
		}
		name := strings.TrimSpace(C.GoString(out))
		C.free(unsafe.Pointer(out))
		changeSettings(func(s *Settings) { b := s.Bars[key]; b.Name = name; s.Bars[key] = b })
		placeBars()
		reloadBar(key)
	case "bident":
		identify(parts[1], 5)
	case "bforget":
		changeSettings(func(s *Settings) { delete(s.Bars, parts[1]) })
		with(func(c ...*C.char) { C.tbHideBar(c[0]) }, parts[1])
		flag(barState.shown, parts[1], false)
		placeBars()
	case "bpanel":
		key, rest := parts[1], parts[2]
		changeSettings(func(s *Settings) { b := s.Bars[key]; b.HiddenPanels = toggle(b.HiddenPanels, rest); s.Bars[key] = b })
		reloadBar(key)
	case "bpanels-all":
		changeSettings(func(s *Settings) { b := s.Bars[parts[1]]; b.HiddenPanels = nil; s.Bars[parts[1]] = b })
		reloadBar(parts[1])
	case "identify":
		for _, key := range shownBars() {
			identify(key, 5)
		}
	case "same":
		changeSettings(func(s *Settings) {
			s.PanelsPerBar = !s.PanelsPerBar
			if s.PanelsPerBar { // each bar starts from what every bar showed
				for k, b := range s.Bars {
					if b.HiddenPanels == nil {
						b.HiddenPanels = slices.Clone(s.HiddenPanels)
						s.Bars[k] = b
					}
				}
			}
		})
		buildMenuPanels()
		placeBars()
		reloadBars()
	case "meetsw":
		changeSettings(func(s *Settings) { s.MeetingSwitch = !s.MeetingSwitch })
		showStatus()
		reloadBars()
	case "add":
		key := parts[1]
		changeSettings(func(s *Settings) {
			if s.Bars == nil {
				s.Bars = map[string]Bar{}
			}
			s.Bars[key] = Bar{Num: freeNum(s.Bars), Role: roleVisitor, Added: true}
		})
		placeBars()
		if !flag(barState.asking, key, true) {
			go askAbout(key)
		}
	default:
		return false
	}
	return true
}

func barsMenuState(id string) (C.int, bool) {
	s := getSettings()
	parts := strings.SplitN(id, "|", 3)
	b := func(v bool) C.int {
		if v {
			return 1
		}
		return 0
	}
	switch parts[0] {
	case "role":
		return b(s.Bars[parts[2]].Role == parts[1]), true
	case "bhide":
		return b(s.Bars[parts[1]].Hidden), true
	case "bpanel":
		return b(!slices.Contains(s.Bars[parts[1]].HiddenPanels, parts[2])), true
	case "same":
		return b(!s.PanelsPerBar), true
	case "meetsw":
		return b(s.MeetingSwitch), true
	}
	return -1, false
}
