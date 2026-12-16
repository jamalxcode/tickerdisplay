package main

import (
	"encoding/json"
	"log"
	"net/http"
	"strings"
	"sync"
	"time"
)

const (
	listenAddr = "127.0.0.1:8787"
	refreshInt = 5 * time.Minute // between feed fetches
)

var news struct {
	sync.RWMutex
	items []Item
}

// refresher fetches feeds in the background so requests never wait on the network.
func refresher() {
	for {
		if cfg, err := loadConfig(); err != nil {
			log.Printf("refresh failed: %v", err)
		} else if items := collectNews(cfg); len(items) > 0 {
			news.Lock()
			news.items = items
			news.Unlock()
		}
		time.Sleep(refreshInt)
	}
}

func noStore(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store") // always serve fresh page/config
		h.ServeHTTP(w, r)
	})
}

// pageFiles lets through only what the page itself loads. The project folder also holds .git,
// logs, tasks.md and the build, none of which belong on a screen.
func pageFiles(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := r.URL.Path
		ok := p == "/" || p == "/index.html" || p == "/stage.js" || p == "/fx.js" || p == "/panels.css" ||
			(strings.HasPrefix(p, "/panels/") && !strings.Contains(p[1:], "/.") &&
				(strings.HasSuffix(p, ".js") || strings.HasSuffix(p, ".json") || strings.HasSuffix(p, ".css")))
		if !ok {
			http.NotFound(w, r)
			return
		}
		h.ServeHTTP(w, r)
	})
}

var (
	handlerOnce sync.Once
	handler     http.Handler
)

// serve listens on 127.0.0.1:8787. The handlers and their background jobs are set up the first
// time only, so retrying after the port was busy doesn't start a second copy of every job.
func serve() error {
	handlerOnce.Do(func() { handler = buildHandler() })
	log.Printf("Ticker bar on http://%s", listenAddr)
	srv := &http.Server{Addr: listenAddr, Handler: handler, ReadHeaderTimeout: 10 * time.Second}
	return srv.ListenAndServe()
}

func buildHandler() http.Handler {
	safeGo("news", refresher)
	mux := http.NewServeMux()
	infoHandlers(mux)
	panelHandlers(mux)
	funHandlers(mux)
	mux.HandleFunc("/news", func(w http.ResponseWriter, r *http.Request) {
		news.RLock()
		items := news.items
		news.RUnlock()
		if items == nil {
			items = []Item{}
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		json.NewEncoder(w).Encode(items)
	})
	mux.HandleFunc("/config.json", configHandler)
	mux.HandleFunc("/alive", aliveHandler)
	mux.Handle("/", pageFiles(http.FileServer(http.Dir(baseDir()))))
	return visitorGuard(noStore(mux))
}
