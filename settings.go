package main

// Your choices from the menu bar (which displays rotate, transition, alerts, screen) live in
// ~/Library/Application Support/Tickerbar/settings.json — not in config.json, so updates from
// GitHub never clash with them. The page reads config.json through /config.json, which applies them.

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
)

type Settings struct {
	HiddenPanels   []string       `json:"hidden_panels"`             // panel ids left out of the rotation
	Transitions    []string       `json:"transitions,omitempty"`     // styles to use in turn (overrides config.json when set)
	Shuffle        bool           `json:"transition_shuffle"`        // pick among them at random instead of in turn
	HourlyFlap     *bool          `json:"hourly_flap,omitempty"`     // overrides config.json when set
	AlertsOff      []string       `json:"alerts_off"`                // news | btc | prayer | aqi | meeting
	Bars           map[string]Bar `json:"bars,omitempty"`            // every bar display, by key (bars.go)
	BarsHidden     bool           `json:"bars_hidden,omitempty"`     // Hide Bars: all of them
	PanelsPerBar   bool           `json:"panels_per_bar,omitempty"`  // each bar has its own displays
	MeetingSwitch  bool           `json:"meeting_switch,omitempty"`  // your bars hide private info during meetings with guests
	MultiBar       bool           `json:"multi_bar,omitempty"`       // the one-bar settings below have been moved to the first bar
	BarHidden      bool           `json:"bar_hidden,omitempty"`      // (before several bars)
	VisitorMode    bool           `json:"visitor_mode,omitempty"`    // (before several bars)
	Screen         string         `json:"screen,omitempty"`          // (before several bars)
	ListsRefreshed string         `json:"lists_refreshed,omitempty"` // ISO week of the last crypto re-rank
}

var settings struct {
	sync.Mutex
	s      Settings
	loaded bool
}

func settingsPath() string {
	dir, _ := os.UserConfigDir() // ~/Library/Application Support
	return filepath.Join(dir, "Tickerbar", "settings.json")
}

// getSettings returns a copy of the current settings, loading them on first use.
func getSettings() Settings {
	settings.Lock()
	defer settings.Unlock()
	if !settings.loaded {
		if data, err := os.ReadFile(settingsPath()); err == nil {
			if err := json.Unmarshal(data, &settings.s); err != nil {
				// keep the damaged file for a look, and start from defaults rather than half-read settings
				log.Printf("settings.json unreadable (%v): saved as settings.json.bad, starting fresh", err)
				os.WriteFile(settingsPath()+".bad", data, 0o644)
				settings.s = Settings{MultiBar: true} // every bar counts as new: visitor mode until you say otherwise
			}
		}
		settings.loaded = true
	}
	s := settings.s
	s.HiddenPanels = slices.Clone(s.HiddenPanels)
	s.AlertsOff = slices.Clone(s.AlertsOff)
	s.Transitions = slices.Clone(s.Transitions)
	if s.Bars != nil {
		bars := make(map[string]Bar, len(s.Bars))
		for k, b := range s.Bars {
			b.HiddenPanels = slices.Clone(b.HiddenPanels)
			bars[k] = b
		}
		s.Bars = bars
	}
	return s
}

func settingsExist() bool { _, err := os.Stat(settingsPath()); return err == nil }

// changeSettings applies fn and saves.
func changeSettings(fn func(*Settings)) {
	getSettings()
	settings.Lock()
	fn(&settings.s)
	data, _ := json.MarshalIndent(settings.s, "", "  ")
	settings.Unlock()
	if err := writeFileAtomic(settingsPath(), data); err != nil {
		log.Printf("saving settings: %v", err)
	}
}

func toggle(list []string, v string) []string {
	if i := slices.Index(list, v); i >= 0 {
		return slices.Delete(list, i, i+1)
	}
	return append(list, v)
}

// alert switches map to the config.json "breaking" fields that turn them off when 0
var alertFields = map[string]string{"news": "news_minutes", "btc": "btc_move_pct", "prayer": "prayer_minutes", "aqi": "aqi", "meeting": "meeting_minutes"}

// mergedConfig is config.json with the menu choices applied.
func mergedConfig(barKey string, isBar bool) (map[string]any, error) {
	data, err := configData()
	if err != nil {
		return nil, err
	}
	var cfg map[string]any
	if err := json.Unmarshal(data, &cfg); err != nil {
		return nil, err
	}
	s := getSettings()
	visitor := (isBar && barVisitor(barKey)) || (!isBar && forcedVisitor())
	hiddenPanels := s.HiddenPanels
	if isBar {
		b, known := s.Bars[barKey]
		if s.PanelsPerBar && known {
			hiddenPanels = b.HiddenPanels
		}
		role, name := b.Role, b.title()
		if !known {
			role, name = roleVisitor, "Unknown bar"
		}
		cfg["bar"] = map[string]any{"num": b.Num, "name": name, "role": role, "visitor": visitor,
			"meeting": role == roleMine && visitor && meetingSwitched(), "several": len(s.Bars) > 1}
	}
	cfg["visitor_mode"] = visitor
	cfg["private_panels"] = privatePanels
	allowed := visitorPanels()
	cfg["visitor_panels"] = allowed
	if modes, ok := cfg["modes"].([]any); ok {
		var keep []any
		for _, m := range modes {
			id := ""
			if mm, ok := m.(map[string]any); ok {
				id = fmt.Sprint(mm["id"])
			}
			if slices.Contains(hiddenPanels, id) || (visitor && !slices.Contains(allowed, id)) {
				continue
			}
			keep = append(keep, m)
		}
		if keep == nil {
			keep = []any{map[string]any{"id": "markets", "seconds": 0}}
		}
		cfg["modes"] = keep
	}
	if len(s.Transitions) > 0 {
		cfg["transitions"] = s.Transitions
	}
	if s.Shuffle {
		cfg["transition_shuffle"] = true
	}
	if s.HourlyFlap != nil {
		cfg["hourly_flap"] = *s.HourlyFlap
	}
	b, _ := cfg["breaking"].(map[string]any)
	if b == nil {
		b = map[string]any{}
		cfg["breaking"] = b
	}
	if visitor {
		b["meeting_minutes"] = 0
	}
	for _, a := range s.AlertsOff {
		if f := alertFields[a]; f != "" {
			b[f] = 0
		}
	}
	return cfg, nil
}

func configHandler(w http.ResponseWriter, r *http.Request) {
	key, isBar := requestBar(r)
	cfg, err := mergedConfig(key, isBar)
	if err != nil {
		http.Error(w, err.Error(), 500)
		return
	}
	writeJSON(w, cfg)
}

// Visitor mode: for a bar that faces people across the desk. These panels show private things
// (meetings, to-dos, what you're listening to, what's running on your Mac); in visitor mode they
// leave the rotation, the meeting alert is off, and the server refuses their data outright, so
// nothing private can reach the screen even if the page asked for it.
var privatePanels = []string{"calendar", "tasks", "music", "system"}

// …and only these panels are shown to visitors (config.json "visitor_panels" can change the list;
// private panels are never allowed, whatever it says).
var defaultVisitorPanels = []string{"today", "heatmap", "clocks", "onthisday", "word", "earth", "quakes", "flags", "sky", "countdown", "skyline"}

func visitorPanels() []string {
	list := defaultVisitorPanels
	if cfg, err := loadConfig(); err == nil && len(cfg.VisitorPanels) > 0 {
		list = cfg.VisitorPanels
	}
	var out []string
	for _, id := range list {
		if !slices.Contains(privatePanels, id) {
			out = append(out, id)
		}
	}
	return out
}

var privatePaths = []string{"/agenda", "/music", "/system", "/tasks.md", "/.helper/", "/config.before-update.json"}

// config.json "visitor_mode": true makes every bar (and any browser) a visitor screen
func forcedVisitor() bool {
	cfg, err := loadConfig()
	return err == nil && cfg.VisitorMode
}

// visitorGuard answers 403 for private data when the bar asking is a visitor bar.
func visitorGuard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if requestVisitor(r) {
			path := strings.ToLower(r.URL.Path) // the Mac's disk ignores case: /Tasks.md is tasks.md
			for _, p := range privatePaths {
				if path == p || strings.TrimSuffix(path, "/") == p || (strings.HasSuffix(p, "/") && strings.HasPrefix(path, p)) {
					w.Header().Set("Content-Type", "application/json")
					w.WriteHeader(http.StatusForbidden)
					w.Write([]byte(`{"visitor_mode":true}`))
					return
				}
			}
		}
		next.ServeHTTP(w, r)
	})
}

// panelNames lists every display the menu offers, in config order (falling back to the known set).
var panelTitles = map[string]string{
	"markets": "Markets (price tapes)", "today": "Today — weather & prayer", "btc": "Bitcoin chart",
	"calendar": "Calendar", "heatmap": "Market heatmap", "fx": "Dinar & gold", "clocks": "World clocks",
	"tasks": "To do", "flights": "Airspace radar", "music": "Now playing", "system": "Your Mac",
	"onthisday": "On this day", "word": "Word of the day", "earth": "Earth — day & night", "quakes": "Earthquakes",
	"flags": "Guess the flag", "sky": "Sky tonight", "countdown": "Countdowns", "skyline": "Kuwait skyline (ambient)",
}

func panelIDs() []string {
	var ids []string
	if cfg, err := loadConfig(); err == nil {
		for _, m := range cfg.Modes {
			if !slices.Contains(ids, m.ID) {
				ids = append(ids, m.ID)
			}
		}
	}
	if len(ids) == 0 {
		ids = []string{"markets", "today", "btc", "calendar", "heatmap", "fx", "clocks", "tasks", "flights", "music", "system"}
	}
	return ids
}
