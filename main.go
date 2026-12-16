// Tickerbar: the menu bar app that shows the ticker on the bar display, and its command line.
//
//	Tickerbar                        (no arguments) run as the menu bar app — see app.go
//	tickerbar serve                  only the page/data server on 127.0.0.1:8787
//	tickerbar update-lists           re-rank the top crypto in config.json
//	tickerbar make-icon <dir>        draw the app icon into an .iconset folder
package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// Config mirrors config.json. Field order here is the order written back to disk.
type Config struct {
	Rows              []Row       `json:"rows"`
	News              []Feed      `json:"news"`
	Clocks            [][]string  `json:"clocks"`
	NewsPriority      []Tier      `json:"news_priority"`
	NewsMaxAgeHours   float64     `json:"news_max_age_hours"`
	NewsGeneralMax    int         `json:"news_general_max"`
	Location          *Location   `json:"location,omitempty"`
	Modes             []Mode      `json:"modes,omitempty"`
	Transition        string      `json:"transition,omitempty"`         // wipe | flap | push | roll | fade
	Transitions       []string    `json:"transitions,omitempty"`        // several styles, taken in turn
	TransitionShuffle bool        `json:"transition_shuffle,omitempty"` // …or at random
	HourlyFlap        *bool       `json:"hourly_flap,omitempty"`        // split-flap on the first switch of each hour
	Breaking          *Breaking   `json:"breaking,omitempty"`
	WorldClocks       []WorldClk  `json:"world_clocks,omitempty"`
	Flights           *Flights    `json:"flights,omitempty"`
	DisplayName       string      `json:"display_name,omitempty"`   // part of the bar display's name (default LC0801)
	VisitorMode       bool        `json:"visitor_mode,omitempty"`   // always hide private panels on this setup
	VisitorPanels     []string    `json:"visitor_panels,omitempty"` // panels shown in visitor mode
	Countdowns        []Countdown `json:"countdowns,omitempty"`     // your own dates for the Countdowns panel
}

// Breaking sets when the breaking takeover interrupts the rotation (0 turns a trigger off).
type Breaking struct {
	Seconds        int     `json:"seconds"`         // how long a takeover stays up
	NewsRegion     string  `json:"news_region"`     // news tier that counts as breaking
	NewsMinutes    int     `json:"news_minutes"`    // ...when a headline is newer than this
	BTCMovePct     float64 `json:"btc_move_pct"`    // BTC move within an hour
	PrayerMinutes  int     `json:"prayer_minutes"`  // warning before each prayer
	AQI            int     `json:"aqi"`             // air quality alert level (US AQI)
	MeetingMinutes int     `json:"meeting_minutes"` // warning before each calendar event
}

type Countdown struct {
	Name string `json:"name"`
	Date string `json:"date"` // YYYY-MM-DD (or MM-DD for every year)
	Icon string `json:"icon,omitempty"`
}

type WorldClk struct {
	Name string  `json:"name"`
	TZ   string  `json:"tz"`
	Lat  float64 `json:"lat"`
	Lon  float64 `json:"lon"`
}

// Flights is the centre and radius of the airspace radar.
type Flights struct {
	Name    string  `json:"name"`
	Lat     float64 `json:"lat"`
	Lon     float64 `json:"lon"`
	RangeNM int     `json:"range_nm"`
}

// Location drives the weather, air quality and prayer times panel.
type Location struct {
	Name         string  `json:"name"`
	Lat          float64 `json:"lat"`
	Lon          float64 `json:"lon"`
	TZ           string  `json:"tz"`
	PrayerMethod int     `json:"prayer_method"` // Aladhan calculation method (9 = Kuwait)
}

// Mode is one panel in the rotation of the middle of the bar, shown for Seconds.
type Mode struct {
	ID      string `json:"id"` // markets | today | system
	Seconds int    `json:"seconds"`
}

type Row struct {
	Label   string     `json:"label"`
	Symbols [][]string `json:"symbols"` // [TradingView symbol, label]
}

type Feed struct {
	Name  string `json:"name"`
	URL   string `json:"url"`
	Limit int    `json:"limit,omitempty"`
}

type Tier struct {
	Region   string   `json:"region"`
	Color    string   `json:"color"`
	Keywords []string `json:"keywords"`
	Max      int      `json:"max"`
}

// baseDir is the project folder holding config.json, index.html and the panels. For the
// command-line binary that's its own folder; Tickerbar.app records it at build time in
// Contents/Resources/repo-path, so the app always serves the live files from the repo.
func baseDir() string {
	exe, err := os.Executable()
	if err != nil {
		return "."
	}
	if real, err := filepath.EvalSymlinks(exe); err == nil {
		exe = real
	}
	if strings.Contains(exe, ".app/Contents/MacOS/") {
		res := filepath.Join(filepath.Dir(filepath.Dir(exe)), "Resources", "repo-path")
		if data, err := os.ReadFile(res); err == nil {
			return strings.TrimSpace(string(data))
		}
	}
	return filepath.Dir(exe)
}

func configPath() string { return filepath.Join(baseDir(), "config.json") }

func loadConfig() (*Config, error) {
	data, err := configData() // falls back to the last version that worked
	if err != nil {
		return nil, err
	}
	cfg := &Config{NewsMaxAgeHours: 48, NewsGeneralMax: 20}
	return cfg, json.Unmarshal(data, cfg)
}

func saveConfig(cfg *Config) error {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false) // keep "S&P 500" and URLs readable
	enc.SetIndent("", "  ")
	if err := enc.Encode(cfg); err != nil {
		return err
	}
	return writeFileAtomic(configPath(), buf.Bytes())
}

func main() {
	if len(os.Args) < 2 {
		runApp() // Tickerbar.app: menu bar + the bar window (app.go)
		return
	}
	var err error
	switch os.Args[1] {
	case "serve":
		err = serve()
	case "update-lists":
		err = updateLists()
	case "make-icon":
		if len(os.Args) < 3 {
			err = fmt.Errorf("make-icon needs an output folder (.iconset)")
		} else {
			err = makeIconset(os.Args[2])
		}
	default:
		err = fmt.Errorf("unknown command %q (usage: tickerbar [serve | update-lists | make-icon <dir.iconset>])", os.Args[1])
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "tickerbar:", err)
		os.Exit(1)
	}
}
