package main

// Data for the visitor-friendly panels:
//   /geo/land     world land outlines (Natural Earth 1:110m), for the Earth, Earthquakes panels
//   /quakes       earthquakes of magnitude 2.5+ in the last 24 hours (USGS)
//   /onthisday    events on today's date from Wikipedia, Kuwait's first

import (
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

var landURLs = []string{
	"https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_land.geojson",
	"https://d2ad6b4ur7yvpq.cloudfront.net/naturalearth-3.3.0/ne_110m_land.geojson",
}

var land struct {
	sync.Mutex
	rings [][][2]float64
}

func landCachePath() string { return filepath.Join(filepath.Dir(settingsPath()), "land.json") }

// landRings returns the land polygons as rings of [lon, lat], rounded to 0.1°.
func landRings() ([][][2]float64, error) {
	land.Lock()
	defer land.Unlock()
	if land.rings != nil {
		return land.rings, nil
	}
	if data, err := os.ReadFile(landCachePath()); err == nil && json.Unmarshal(data, &land.rings) == nil && len(land.rings) > 0 {
		return land.rings, nil
	}
	var gj struct {
		Features []struct {
			Geometry struct {
				Type        string          `json:"type"`
				Coordinates json.RawMessage `json:"coordinates"`
			} `json:"geometry"`
		} `json:"features"`
	}
	var err error
	for _, u := range landURLs {
		if err = getJSON(u, nil, &gj); err == nil {
			break
		}
	}
	if err != nil {
		return nil, err
	}
	round := func(v float64) float64 { return math.Round(v*10) / 10 }
	var rings [][][2]float64
	addPoly := func(poly [][][2]float64) {
		for _, ring := range poly {
			var out [][2]float64
			for _, p := range ring {
				q := [2]float64{round(p[0]), round(p[1])}
				if len(out) == 0 || out[len(out)-1] != q {
					out = append(out, q)
				}
			}
			if len(out) > 3 {
				rings = append(rings, out)
			}
		}
	}
	for _, f := range gj.Features {
		switch f.Geometry.Type {
		case "Polygon":
			var poly [][][2]float64
			if json.Unmarshal(f.Geometry.Coordinates, &poly) == nil {
				addPoly(poly)
			}
		case "MultiPolygon":
			var multi [][][][2]float64
			if json.Unmarshal(f.Geometry.Coordinates, &multi) == nil {
				for _, poly := range multi {
					addPoly(poly)
				}
			}
		}
	}
	if len(rings) == 0 {
		return nil, fmt.Errorf("no land in the map data")
	}
	land.rings = rings
	if data, err := json.Marshal(rings); err == nil {
		os.MkdirAll(filepath.Dir(landCachePath()), 0o755)
		os.WriteFile(landCachePath(), data, 0o644)
	}
	return rings, nil
}

type Quake struct {
	Mag     float64 `json:"mag"`
	Place   string  `json:"place"`
	Time    int64   `json:"time"` // ms
	Lat     float64 `json:"lat"`
	Lon     float64 `json:"lon"`
	Depth   float64 `json:"depth"`
	Tsunami bool    `json:"tsunami"`
	Felt    int     `json:"felt"`
}

var quakesC, onThisDayC cached

func fetchQuakes() error {
	var gj struct {
		Features []struct {
			Properties struct {
				Mag     float64 `json:"mag"`
				Place   string  `json:"place"`
				Time    int64   `json:"time"`
				Tsunami int     `json:"tsunami"`
				Felt    int     `json:"felt"`
			} `json:"properties"`
			Geometry struct {
				Coordinates []float64 `json:"coordinates"`
			} `json:"geometry"`
		} `json:"features"`
	}
	if err := getJSON("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson", nil, &gj); err != nil {
		return err
	}
	qs := []Quake{}
	for _, f := range gj.Features {
		c := f.Geometry.Coordinates
		if len(c) < 3 {
			continue
		}
		p := f.Properties
		qs = append(qs, Quake{Mag: p.Mag, Place: p.Place, Time: p.Time, Lon: c[0], Lat: c[1], Depth: c[2], Tsunami: p.Tsunami == 1, Felt: p.Felt})
	}
	sort.Slice(qs, func(i, j int) bool { return qs[i].Mag > qs[j].Mag })
	quakesC.set(map[string]any{"quakes": qs, "updated": time.Now().Unix()})
	return nil
}

// The bar faces visitors: leave out violent or grim history.
var grim = regexp.MustCompile(`(?i)\b(kill\w*|rape\w*|raped|assault\w*|massacre\w*|bomb\w*|shoot\w*|shot|gunm\w*|murder\w*|terror\w*|hostage\w*|crash\w*|dead|death\w*|died|dies|mutin\w*|clash\w*|execut\w*|genocide|attack\w*|war|wars|warfare|invasion|invad\w*|riot\w*|abuse\w*|suicide|victim\w*|hijack\w*|explo\w*|fire on|opened fire|disaster\w*|casualt\w*|wounded|injur\w*|torture\w*|slave\w*|lynch\w*|stabb\w*|assassin\w*|famine|epidemic|outbreak|nazi\w*|holocaust|sank|sinking|drown\w*|collapse\w*|earthquake\w*|tsunami\w*|hitler|stalin|mussolini|secret police|captur\w*|seizure\w*|fatal\w*|bloody|battle\w*|siege\w*|coup|arrest\w*|sentenced|prison\w*|persecut\w*|deport\w*)\b`)

type OnThisDay struct {
	Year   int    `json:"year"`
	Text   string `json:"text"`
	Title  string `json:"title,omitempty"`
	Desc   string `json:"desc,omitempty"`
	Thumb  string `json:"thumb,omitempty"`
	Kuwait bool   `json:"kuwait,omitempty"`
}

func fetchOnThisDay(month, day int) ([]OnThisDay, error) {
	type feed struct {
		Selected []struct {
			Year  int    `json:"year"`
			Text  string `json:"text"`
			Pages []struct {
				Title       string `json:"normalizedtitle"`
				Description string `json:"description"`
				Thumbnail   struct {
					Source string `json:"source"`
				} `json:"thumbnail"`
			} `json:"pages"`
		} `json:"selected"`
		Events []struct {
			Year  int    `json:"year"`
			Text  string `json:"text"`
			Pages []struct {
				Title       string `json:"normalizedtitle"`
				Description string `json:"description"`
				Thumbnail   struct {
					Source string `json:"source"`
				} `json:"thumbnail"`
			} `json:"pages"`
		} `json:"events"`
	}
	var sel, all feed
	base := fmt.Sprintf("https://en.wikipedia.org/api/rest_v1/feed/onthisday/%%s/%02d/%02d", month, day)
	if err := getJSON(fmt.Sprintf(base, "selected"), nil, &sel); err != nil {
		return nil, err
	}
	getJSON(fmt.Sprintf(base, "events"), nil, &all) // only for Kuwait's own events; fine if it fails
	var out []OnThisDay
	seen := map[string]bool{}
	add := func(year int, text string, title, desc, thumb string, kuwait bool) {
		if seen[text] || len(text) > 230 || grim.MatchString(text) {
			return
		}
		seen[text] = true
		out = append(out, OnThisDay{Year: year, Text: text, Title: title, Desc: desc, Thumb: thumb, Kuwait: kuwait})
	}
	for _, e := range all.Events {
		if strings.Contains(e.Text, "Kuwait") {
			t, d, th := "", "", ""
			if len(e.Pages) > 0 {
				t, d, th = e.Pages[0].Title, e.Pages[0].Description, e.Pages[0].Thumbnail.Source
			}
			add(e.Year, e.Text, t, d, th, true)
		}
	}
	for _, e := range sel.Selected {
		t, d, th := "", "", ""
		for _, p := range e.Pages { // the first page with a picture
			if p.Thumbnail.Source != "" {
				t, d, th = p.Title, p.Description, p.Thumbnail.Source
				break
			}
		}
		if t == "" && len(e.Pages) > 0 {
			t, d = e.Pages[0].Title, e.Pages[0].Description
		}
		add(e.Year, e.Text, t, d, th, false)
	}
	// top up from the full list, those with pictures first
	for pass := 0; pass < 2 && len(out) < 24; pass++ {
		for _, e := range all.Events {
			if len(out) >= 24 {
				break
			}
			if len(e.Pages) == 0 || (pass == 0) != (e.Pages[0].Thumbnail.Source != "") {
				continue
			}
			add(e.Year, e.Text, e.Pages[0].Title, e.Pages[0].Description, e.Pages[0].Thumbnail.Source, false)
		}
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("no events")
	}
	return out, nil
}

func funHandlers(mux *http.ServeMux) {
	every("quakes", 5*time.Minute, fetchQuakes)

	mux.HandleFunc("/geo/land", func(w http.ResponseWriter, r *http.Request) {
		rings, err := landRings()
		if err != nil {
			http.Error(w, err.Error(), 502)
			return
		}
		w.Header().Set("Cache-Control", "max-age=86400")
		writeJSON(w, rings)
	})
	mux.HandleFunc("/quakes", func(w http.ResponseWriter, r *http.Request) {
		v, _ := quakesC.get()
		if v == nil {
			v = map[string]any{"quakes": []Quake{}}
		}
		writeJSON(w, v)
	})
	var otdMu sync.Mutex
	mux.HandleFunc("/onthisday", func(w http.ResponseWriter, r *http.Request) {
		otdMu.Lock()
		defer otdMu.Unlock()
		tz := "Asia/Kuwait"
		if cfg, err := loadConfig(); err == nil && cfg.Location != nil && cfg.Location.TZ != "" {
			tz = cfg.Location.TZ
		}
		loc, err := time.LoadLocation(tz)
		if err != nil {
			loc = time.Local
		}
		now := time.Now().In(loc)
		key := now.Format("01-02")
		if v, at := onThisDayC.get(); v != nil {
			if m := v.(map[string]any); m["date"] == key || time.Since(at) < time.Minute {
				if m["date"] == key {
					writeJSON(w, m)
					return
				}
			}
		}
		items, err := fetchOnThisDay(int(now.Month()), now.Day())
		if err != nil {
			http.Error(w, err.Error(), 502)
			return
		}
		m := map[string]any{"date": key, "label": now.Format("2 January"), "items": items}
		onThisDayC.set(m)
		writeJSON(w, m)
	})
}
