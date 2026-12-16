package main

// Data for the rotating panels: weather + air quality (Open-Meteo), prayer times
// (Aladhan) and live Mac stats. Everything is gathered in the background and the
// page reads it from /info and /system, so requests never wait on the network.

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"regexp"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

var infoData struct {
	sync.RWMutex
	Location   *Location       `json:"location"`
	Forecast   json.RawMessage `json:"forecast"`
	Air        json.RawMessage `json:"air"`
	Prayer     json.RawMessage `json:"prayer"`      // today
	PrayerNext json.RawMessage `json:"prayer_next"` // tomorrow (for Fajr after Isha)
	prayerDay  string
}

// fetchRaw GETs url and returns the reply as raw JSON (via getJSON in lists.go).
func fetchRaw(url string) (json.RawMessage, error) {
	var raw json.RawMessage
	err := getJSON(url, nil, &raw)
	return raw, err
}

// prayerFor fetches one day of Aladhan timings and returns its "data" object.
func prayerFor(loc *Location, day time.Time) (json.RawMessage, error) {
	raw, err := fetchRaw(fmt.Sprintf("https://api.aladhan.com/v1/timings/%s?latitude=%g&longitude=%g&method=%d&timezonestring=%s",
		day.Format("02-01-2006"), loc.Lat, loc.Lon, loc.PrayerMethod, loc.TZ))
	if err != nil {
		return nil, err
	}
	var w struct{ Data json.RawMessage }
	if err := json.Unmarshal(raw, &w); err != nil || w.Data == nil {
		return nil, fmt.Errorf("aladhan: unexpected reply")
	}
	return w.Data, nil
}

// infoRefresher updates the weather every 15 minutes and the prayer times once a day.
func infoRefresher() {
	for {
		cfg, err := loadConfig()
		if err != nil || cfg.Location == nil {
			time.Sleep(time.Minute)
			continue
		}
		loc := cfg.Location
		ll := fmt.Sprintf("latitude=%g&longitude=%g&timezone=auto", loc.Lat, loc.Lon)
		fc, err1 := fetchRaw("https://api.open-meteo.com/v1/forecast?" + ll +
			"&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,wind_direction_10m,weather_code,is_day" +
			"&hourly=temperature_2m,weather_code,is_day,precipitation_probability" +
			"&daily=temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max&forecast_days=2")
		air, err2 := fetchRaw("https://air-quality-api.open-meteo.com/v1/air-quality?" + ll + "&current=us_aqi,pm10,pm2_5,dust")

		tz, err := time.LoadLocation(loc.TZ)
		if err != nil {
			tz = time.Local
		}
		today := time.Now().In(tz)
		var pr, prNext json.RawMessage
		var err3 error
		infoData.RLock()
		stale := infoData.prayerDay != today.Format("2006-01-02")
		infoData.RUnlock()
		if stale {
			if pr, err3 = prayerFor(loc, today); err3 == nil {
				prNext, err3 = prayerFor(loc, today.AddDate(0, 0, 1))
			}
		}

		infoData.Lock()
		infoData.Location = loc
		if err1 == nil {
			infoData.Forecast = fc
		}
		if err2 == nil {
			infoData.Air = air
		}
		if stale && err3 == nil {
			infoData.Prayer, infoData.PrayerNext, infoData.prayerDay = pr, prNext, today.Format("2006-01-02")
		}
		infoData.Unlock()
		for _, e := range []error{err1, err2, err3} {
			if e != nil {
				log.Printf("info refresh: %v", e)
			}
		}
		// retry soon while anything is missing (e.g. no network right after login)
		if err1 != nil || err2 != nil || err3 != nil {
			time.Sleep(time.Minute)
		} else {
			time.Sleep(15 * time.Minute)
		}
	}
}

// ---------------- Mac system stats ----------------

type Proc struct {
	Name string  `json:"name"`
	CPU  float64 `json:"cpu"`
}

type SysStats struct {
	CPU      float64   `json:"cpu"`       // % busy
	MemUsed  float64   `json:"mem_used"`  // bytes
	MemTotal float64   `json:"mem_total"` // bytes
	NetRx    float64   `json:"net_rx"`    // bytes/s
	NetTx    float64   `json:"net_tx"`
	NetIf    string    `json:"net_if"`
	DiskFree float64   `json:"disk_free"`
	DiskSize float64   `json:"disk_size"`
	Battery  int       `json:"battery"` // %, -1 when there is none
	Charging string    `json:"charging"`
	OnAC     bool      `json:"on_ac"`
	Load     []float64 `json:"load"`
	Uptime   int64     `json:"uptime"` // seconds
	Cores    int       `json:"cores"`
	Top      []Proc    `json:"top"`
	// history for the sparklines, oldest first
	HistCPU []float64 `json:"hist_cpu"`
	HistMem []float64 `json:"hist_mem"`
	HistRx  []float64 `json:"hist_rx"`
	HistTx  []float64 `json:"hist_tx"`
}

const histLen = 100 // samples (~3s apart, so about 5 minutes)

var sysData struct {
	sync.RWMutex
	s SysStats
}

var (
	reCPU  = regexp.MustCompile(`CPU usage: [\d.]+% user, [\d.]+% sys, ([\d.]+)% idle`)
	reMem  = regexp.MustCompile(`PhysMem: (\d+)([KMGT]) used`)
	reBatt = regexp.MustCompile(`(\d+)%; ([a-zA-Z ]+);`)
	reBoot = regexp.MustCompile(`sec = (\d+)`)
)

func run(name string, args ...string) string {
	out, _ := runFor(20*time.Second, name, args...) // a hung tool mustn't stop the sampler
	return string(out)
}

func unit(n string, u string) float64 {
	v, _ := strconv.ParseFloat(n, 64)
	switch u {
	case "K":
		return v * (1 << 10)
	case "M":
		return v * (1 << 20)
	case "G":
		return v * (1 << 30)
	case "T":
		return v * (1 << 40)
	}
	return v
}

// netBytes returns total in/out bytes on the interface the default route uses.
func netBytes() (iface string, rx, tx float64) {
	for _, l := range strings.Split(run("/sbin/route", "-n", "get", "default"), "\n") {
		if f := strings.Fields(l); len(f) == 2 && f[0] == "interface:" {
			iface = f[1]
		}
	}
	if iface == "" {
		return
	}
	for _, l := range strings.Split(run("/usr/sbin/netstat", "-ibn", "-I", iface), "\n") {
		f := strings.Fields(l)
		if len(f) >= 10 && strings.HasPrefix(f[2], "<Link#") {
			// Name Mtu Network Address Ipkts Ierrs Ibytes Opkts Oerrs Obytes
			rx, _ = strconv.ParseFloat(f[6], 64)
			tx, _ = strconv.ParseFloat(f[9], 64)
			return
		}
	}
	return
}

func topProcs() []Proc {
	var ps []Proc
	merged := map[string]float64{}
	for _, l := range strings.Split(run("/bin/ps", "-Aceo", "pcpu=,comm="), "\n") {
		f := strings.Fields(l)
		if len(f) < 2 {
			continue
		}
		v, _ := strconv.ParseFloat(f[0], 64)
		if name := strings.Join(f[1:], " "); name == "top" || name == "ps" || name == "sysmond" {
			continue // our own sampling, not real load
		}
		merged[strings.Join(f[1:], " ")] += v // group helpers (e.g. many "Brave Browser Helper")
	}
	for n, v := range merged {
		ps = append(ps, Proc{n, v})
	}
	sort.Slice(ps, func(i, j int) bool { return ps[i].CPU > ps[j].CPU })
	if len(ps) > 5 {
		ps = ps[:5]
	}
	return ps
}

func push(h []float64, v float64) []float64 {
	h = append(h, v)
	if len(h) > histLen {
		h = h[len(h)-histLen:]
	}
	return h
}

func sysSampler() {
	memTotal, _ := strconv.ParseFloat(strings.TrimSpace(run("/usr/sbin/sysctl", "-n", "hw.memsize")), 64)
	var s SysStats
	s.Cores = runtime.NumCPU()
	s.MemTotal = memTotal
	lastIf, lastRx, lastTx := netBytes()
	lastT := time.Now()
	for {
		// top's second sample is the CPU use over the 1 second between them
		out := run("/usr/bin/top", "-l", "2", "-n", "0", "-s", "1")
		if m := reCPU.FindAllStringSubmatch(out, -1); len(m) > 0 {
			idle, _ := strconv.ParseFloat(m[len(m)-1][1], 64)
			s.CPU = 100 - idle
		}
		if m := reMem.FindAllStringSubmatch(out, -1); len(m) > 0 {
			s.MemUsed = unit(m[len(m)-1][1], m[len(m)-1][2])
		}

		iface, rx, tx := netBytes()
		dt := time.Since(lastT).Seconds()
		if iface == lastIf && dt > 0 && rx >= lastRx && tx >= lastTx {
			s.NetRx, s.NetTx = (rx-lastRx)/dt, (tx-lastTx)/dt
		} else {
			s.NetRx, s.NetTx = 0, 0 // interface changed: skip one sample
		}
		s.NetIf, lastIf, lastRx, lastTx, lastT = iface, iface, rx, tx, time.Now()

		var fs syscall.Statfs_t
		if syscall.Statfs("/System/Volumes/Data", &fs) == nil || syscall.Statfs("/", &fs) == nil {
			s.DiskFree = float64(fs.Bavail) * float64(fs.Bsize)
			s.DiskSize = float64(fs.Blocks) * float64(fs.Bsize)
		}

		batt := run("/usr/bin/pmset", "-g", "batt")
		s.Battery, s.Charging = -1, ""
		if m := reBatt.FindStringSubmatch(batt); m != nil {
			s.Battery, _ = strconv.Atoi(m[1])
			s.Charging = strings.TrimSpace(m[2])
		}
		s.OnAC = strings.Contains(batt, "AC Power")

		s.Load = s.Load[:0]
		for _, f := range strings.Fields(strings.Trim(strings.TrimSpace(run("/usr/sbin/sysctl", "-n", "vm.loadavg")), "{}")) {
			v, _ := strconv.ParseFloat(f, 64)
			s.Load = append(s.Load, v)
		}
		if m := reBoot.FindStringSubmatch(run("/usr/sbin/sysctl", "-n", "kern.boottime")); m != nil {
			b, _ := strconv.ParseInt(m[1], 10, 64)
			s.Uptime = time.Now().Unix() - b
		}
		s.Top = topProcs()

		s.HistCPU = push(s.HistCPU, s.CPU)
		if s.MemTotal > 0 {
			s.HistMem = push(s.HistMem, s.MemUsed/s.MemTotal*100)
		}
		s.HistRx = push(s.HistRx, s.NetRx)
		s.HistTx = push(s.HistTx, s.NetTx)

		snap := s
		snap.Load = append([]float64(nil), s.Load...)
		snap.HistCPU = append([]float64(nil), s.HistCPU...)
		snap.HistMem = append([]float64(nil), s.HistMem...)
		snap.HistRx = append([]float64(nil), s.HistRx...)
		snap.HistTx = append([]float64(nil), s.HistTx...)
		sysData.Lock()
		sysData.s = snap
		sysData.Unlock()
		time.Sleep(2 * time.Second)
	}
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	json.NewEncoder(w).Encode(v)
}

func infoHandlers(mux *http.ServeMux) {
	safeGo("weather & prayer", infoRefresher)
	safeGo("system sampler", sysSampler)
	mux.HandleFunc("/info", func(w http.ResponseWriter, r *http.Request) {
		infoData.RLock()
		defer infoData.RUnlock()
		writeJSON(w, &infoData)
	})
	mux.HandleFunc("/system", func(w http.ResponseWriter, r *http.Request) {
		sysData.RLock()
		s := sysData.s
		sysData.RUnlock()
		writeJSON(w, s)
	})
}
