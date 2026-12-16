package main

// Data for the extra panels. Each source refreshes in the background (or on demand
// with a short cache for live ones) so page requests never wait on the network:
//   /markets   S&P 500 sector moves (Yahoo) + top 30 crypto (CoinGecko) for the heatmap
//   /btc       24h of 15-minute BTC candles + 24h stats (Binance)
//   /fx        KWD exchange rates (open.er-api.com) + gold and silver (Yahoo)
//   /agenda    calendar events + reminders (menu bar app) + tasks.md
//   /music     Spotify / Music now playing (menu bar app) + cover art (iTunes)
//   /flights   aircraft near Kuwait airport (adsb.lol, adsb.fi fallback)

import (
	"fmt"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"runtime/debug"
	"strings"
	"sync"
	"time"
)

// cached holds the latest JSON for one endpoint.
type cached struct {
	sync.RWMutex
	data any
	at   time.Time
}

func (c *cached) set(v any) { c.Lock(); c.data, c.at = v, time.Now(); c.Unlock() }
func (c *cached) get() (any, time.Time) {
	c.RLock()
	defer c.RUnlock()
	return c.data, c.at
}

var (
	marketsC, btcC, fxC, flightsC cached
	artCache                      sync.Map // "artist|album" → art URL
)

// guarded runs fn, turning a panic into an error
func guarded(name string, fn func() error) (err error) {
	defer func() {
		if r := recover(); r != nil {
			log.Printf("PANIC in %s: %v\n%s", name, r, debug.Stack())
			err = fmt.Errorf("panic: %v", r)
		}
	}()
	return fn()
}

// every runs fn now and then every d, logging failures (retrying after a minute).
func every(name string, d time.Duration, fn func() error) {
	go func() {
		for {
			if err := guarded(name, fn); err != nil {
				log.Printf("%s: %v", name, err)
				time.Sleep(time.Minute)
				continue
			}
			time.Sleep(d)
		}
	}()
}

// ---------- heatmap ----------

var sectors = [][2]string{
	{"XLK", "Technology"}, {"XLF", "Financials"}, {"XLV", "Health Care"}, {"XLY", "Consumer Disc."},
	{"XLC", "Communication"}, {"XLI", "Industrials"}, {"XLP", "Consumer Staples"}, {"XLE", "Energy"},
	{"XLU", "Utilities"}, {"XLRE", "Real Estate"}, {"XLB", "Materials"},
}

// approximate S&P 500 weights (%), used to size the tiles
var sectorWeight = map[string]float64{"XLK": 31, "XLF": 13, "XLV": 10, "XLY": 10, "XLC": 9.5,
	"XLI": 8.5, "XLP": 5.5, "XLE": 3.3, "XLU": 2.5, "XLRE": 2.2, "XLB": 2}

type Quote struct {
	Symbol string  `json:"symbol"`
	Name   string  `json:"name"`
	Price  float64 `json:"price"`
	Change float64 `json:"change"` // % today
	Weight float64 `json:"weight"`
}

// yahooQuotes returns last price and % change from the previous close.
func yahooQuotes(symbols []string) (map[string]Quote, error) {
	var r struct {
		Spark struct {
			Result []struct {
				Symbol   string
				Response []struct {
					Meta struct {
						RegularMarketPrice float64 `json:"regularMarketPrice"`
						PreviousClose      float64 `json:"chartPreviousClose"`
					}
				}
			}
		}
	}
	if err := getJSON("https://query1.finance.yahoo.com/v7/finance/spark?range=1d&interval=1d&symbols="+
		url.QueryEscape(strings.Join(symbols, ",")), nil, &r); err != nil {
		return nil, err
	}
	out := map[string]Quote{}
	for _, s := range r.Spark.Result {
		if len(s.Response) == 0 {
			continue
		}
		m := s.Response[0].Meta
		q := Quote{Symbol: s.Symbol, Price: m.RegularMarketPrice}
		if m.PreviousClose > 0 {
			q.Change = (m.RegularMarketPrice/m.PreviousClose - 1) * 100
		}
		out[s.Symbol] = q
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("yahoo: no quotes")
	}
	return out, nil
}

func refreshMarkets() error {
	syms := []string{"SPY"}
	for _, s := range sectors {
		syms = append(syms, s[0])
	}
	q, err := yahooQuotes(syms)
	if err != nil {
		return err
	}
	var sec []Quote
	for _, s := range sectors {
		if v, ok := q[s[0]]; ok {
			v.Name, v.Weight = s[1], sectorWeight[s[0]]
			sec = append(sec, v)
		}
	}
	var coins []struct {
		Symbol    string  `json:"symbol"`
		Name      string  `json:"name"`
		Price     float64 `json:"current_price"`
		MarketCap float64 `json:"market_cap"`
		Change    float64 `json:"price_change_percentage_24h"`
	}
	if err := getJSON("https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=60&page=1", nil, &coins); err != nil {
		return err
	}
	var crypto []Quote
	for _, c := range coins {
		sym, name := strings.ToUpper(c.Symbol), strings.ToLower(c.Name)
		// also skip anything pegged near $1 (stablecoins not on the list yet)
		if stablecoins[sym] || notACoin(sym, name) || c.Price > .97 && c.Price < 1.03 && c.Change > -.5 && c.Change < .5 {
			continue
		}
		crypto = append(crypto, Quote{Symbol: sym, Name: c.Name, Price: c.Price, Change: c.Change, Weight: c.MarketCap})
		if len(crypto) == 30 {
			break
		}
	}
	marketsC.set(map[string]any{"spy": q["SPY"], "sectors": sec, "crypto": crypto})
	return nil
}

// notACoin skips stablecoins, wrapped/staked copies and tokenized funds (BUIDL, USYC...)
func notACoin(sym, name string) bool {
	if strings.Contains(sym, "USD") || strings.Contains(sym, "EUR") || strings.Contains(sym, "_") || strings.HasPrefix(sym, "USY") {
		return true
	}
	for _, w := range []string{"wrapped", "staked", "bridged", "treasury", "fund", "heloc", "tokenized", "yield", "institutional", "dollar", "usd", "gold"} {
		if strings.Contains(name, w) {
			return true
		}
	}
	return false
}

// ---------- BTC chart ----------

func refreshBTC() error {
	var k [][]any
	if err := getJSON("https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=15m&limit=96", nil, &k); err != nil {
		return err
	}
	num := func(v any) float64 { var f float64; fmt.Sscan(fmt.Sprint(v), &f); return f }
	candles := make([][6]float64, 0, len(k)) // time(ms), open, high, low, close, volume
	for _, c := range k {
		if len(c) >= 6 {
			candles = append(candles, [6]float64{num(c[0]), num(c[1]), num(c[2]), num(c[3]), num(c[4]), num(c[5])})
		}
	}
	var t struct {
		High        string `json:"highPrice"`
		Low         string `json:"lowPrice"`
		QuoteVolume string `json:"quoteVolume"`
		ChangePct   string `json:"priceChangePercent"`
	}
	if err := getJSON("https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT", nil, &t); err != nil {
		return err
	}
	btcC.set(map[string]any{"candles": candles, "high": num(t.High), "low": num(t.Low),
		"volume_usd": num(t.QuoteVolume), "change_pct": num(t.ChangePct)})
	return nil
}

// ---------- KWD currency board ----------

var fxCodes = []string{"USD", "EUR", "GBP", "SAR", "AED", "QAR", "BHD", "OMR", "EGP", "INR", "JPY", "TRY", "CHF", "CNY"}

func refreshFX() error {
	var r struct {
		Result string             `json:"result"`
		Rates  map[string]float64 `json:"rates"`
		Time   int64              `json:"time_last_update_unix"`
	}
	if err := getJSON("https://open.er-api.com/v6/latest/KWD", nil, &r); err != nil {
		return err
	}
	if r.Result != "success" || r.Rates["USD"] == 0 {
		return fmt.Errorf("er-api: %s", r.Result)
	}
	rates := map[string]float64{}
	for _, c := range fxCodes {
		rates[c] = r.Rates[c] // units of c per 1 KWD
	}
	out := map[string]any{"rates": rates, "codes": fxCodes, "updated": r.Time}
	if q, err := yahooQuotes([]string{"GC=F", "SI=F"}); err == nil {
		kwdPerUSD := 1 / r.Rates["USD"]
		const ozGram = 31.1034768
		if g, ok := q["GC=F"]; ok && g.Price > 0 {
			gram := g.Price / ozGram * kwdPerUSD // 24k, KWD per gram
			out["gold"] = map[string]any{"usd_oz": g.Price, "change": g.Change,
				"k24": gram, "k22": gram * 22 / 24, "k21": gram * 21 / 24, "k18": gram * 18 / 24}
		}
		if s, ok := q["SI=F"]; ok && s.Price > 0 {
			out["silver"] = map[string]any{"usd_oz": s.Price, "change": s.Change}
		}
	}
	fxC.set(out)
	return nil
}

// ---------- calendar, reminders, tasks ----------

// Calendar, reminders and now playing come from the menu bar app (EventKit / AppleScript in
// app_darwin.m), which fills these caches. Run as a plain server, they stay empty.
var agendaC, musicC cached

// tasks.md: "- [ ] task" lines are open tasks ("- [x]" done ones are skipped)
func localTasks() []map[string]any {
	data, err := os.ReadFile(filepath.Join(baseDir(), "tasks.md"))
	if err != nil {
		return nil
	}
	var out []map[string]any
	for _, l := range strings.Split(string(data), "\n") {
		l = strings.TrimSpace(l)
		if t, ok := strings.CutPrefix(l, "- [ ] "); ok && strings.TrimSpace(t) != "" {
			out = append(out, map[string]any{"title": strings.TrimSpace(t), "list": "tasks.md", "color": "#8593a8"})
		}
	}
	return out
}

// ---------- now playing ----------

// coverArt looks up album art on the iTunes Search API (for Music, which has no art URL).
func coverArt(artist, album string) string {
	key := artist + "|" + album
	if v, ok := artCache.Load(key); ok {
		return v.(string)
	}
	var r struct {
		Results []struct {
			Art string `json:"artworkUrl100"`
		}
	}
	art := ""
	if getJSON("https://itunes.apple.com/search?entity=album&limit=1&term="+url.QueryEscape(artist+" "+album), nil, &r) == nil && len(r.Results) > 0 {
		art = strings.Replace(r.Results[0].Art, "100x100", "600x600", 1)
	}
	artCache.Store(key, art)
	return art
}

// ---------- flights ----------

func fetchFlights(lat, lon float64, nm int) (any, error) {
	var last error
	for _, base := range []string{"https://api.adsb.lol/v2/lat/%g/lon/%g/dist/%d", "https://opendata.adsb.fi/api/v2/lat/%g/lon/%g/dist/%d"} {
		var r struct {
			AC []map[string]any `json:"ac"`
		}
		if last = getJSON(fmt.Sprintf(base, lat, lon, nm), nil, &r); last == nil {
			out := []map[string]any{}
			for _, a := range r.AC {
				if a["lat"] == nil || a["lon"] == nil {
					continue
				}
				keep := map[string]any{}
				for _, k := range []string{"flight", "r", "t", "alt_baro", "gs", "track", "lat", "lon", "baro_rate", "squawk", "desc", "ownOp"} {
					if v, ok := a[k]; ok {
						keep[k] = v
					}
				}
				out = append(out, keep)
			}
			return out, nil
		}
	}
	return nil, last
}

func panelHandlers(mux *http.ServeMux) {
	every("markets", 2*time.Minute, refreshMarkets)
	every("btc", time.Minute, refreshBTC)
	every("fx", time.Hour, refreshFX)

	serveCached := func(path string, c *cached) {
		mux.HandleFunc(path, func(w http.ResponseWriter, r *http.Request) {
			v, _ := c.get()
			writeJSON(w, v)
		})
	}
	serveCached("/markets", &marketsC)
	serveCached("/btc", &btcC)
	serveCached("/fx", &fxC)

	mux.HandleFunc("/agenda", func(w http.ResponseWriter, r *http.Request) {
		v, _ := agendaC.get()
		ev, _ := v.(map[string]any)
		if ev == nil {
			ev = map[string]any{"calendar_access": "unknown", "reminders_access": "unknown", "events": []any{}, "reminders": []any{}}
		}
		out := map[string]any{}
		for k, x := range ev {
			out[k] = x
		}
		out["tasks"] = localTasks()
		writeJSON(w, out)
	})

	mux.HandleFunc("/music", func(w http.ResponseWriter, r *http.Request) {
		v, at := musicC.get()
		m, _ := v.(map[string]any)
		if m == nil || time.Since(at) > 15*time.Second {
			m = map[string]any{"playing": false}
		}
		if p, _ := m["playing"].(bool); p {
			if art, _ := m["art"].(string); art == "" {
				out := make(map[string]any, len(m)+1) // a copy: the cached map is shared by every request
				for k, x := range m {
					out[k] = x
				}
				a, _ := m["artist"].(string)
				al, _ := m["album"].(string)
				out["art"] = coverArt(a, al)
				m = out
			}
		}
		writeJSON(w, m)
	})

	var flightsMu sync.Mutex
	mux.HandleFunc("/flights", func(w http.ResponseWriter, r *http.Request) {
		flightsMu.Lock()
		defer flightsMu.Unlock()
		v, at := flightsC.get()
		if time.Since(at) > 15*time.Second { // fetched only while the panel is on screen
			cfg, err := loadConfig()
			lat, lon, nm := 29.2266, 47.9689, 120 // Kuwait International (OKKK)
			if err == nil && cfg.Flights != nil {
				lat, lon, nm = cfg.Flights.Lat, cfg.Flights.Lon, cfg.Flights.RangeNM
			}
			if fresh, err := fetchFlights(lat, lon, nm); err == nil {
				v = map[string]any{"center": []float64{lat, lon}, "range_nm": nm, "aircraft": fresh}
				flightsC.set(v)
			} else {
				log.Printf("flights: %v", err)
			}
		}
		writeJSON(w, v)
	})
}
