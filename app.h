// The macOS side of Tickerbar.app (app_darwin.m), called from Go (app.go).
// Functions that touch AppKit hop to the main thread themselves, so Go can call them from any goroutine.
#include <stdlib.h>

void tbInit(const void *png, int len, double w, double h);   // status item with a template icon (w×h points)
void tbRun(void);                                             // run the app; never returns
void tbQuit(void);

// menu: kind 0 action, 1 checkbox (state from goMenuState), 2 separator, 3 submenu, 4 disabled label
void tbMenuAdd(const char *parent, const char *ident, const char *title, int kind);
void tbMenuClear(const char *parent);
void tbMenuSet(const char *ident, const char *title, int enabled);

char *tbScreens(void);                                        // JSON [{name, main, w, h}]; caller frees
void tbShowBar(const char *url, const char *screen);          // full-screen web view on that screen
void tbHideBar(void);
void tbLoad(const char *url);
void tbReload(void);

void tbAlert(const char *title, const char *msg);
int tbConfirm(const char *title, const char *msg, const char *ok, const char *cancel);
void tbOpen(const char *pathOrURL);

void tbRequestEventKit(void);                                 // asks for Calendar + Reminders once
char *tbAgendaJSON(void);                                     // events + reminders; caller frees
char *tbMusicJSON(void);                                      // Spotify / Music now playing; caller frees
