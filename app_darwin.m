// AppKit / WebKit / EventKit side of Tickerbar.app. Kept deliberately small: the menu's contents,
// settings and all decisions live in Go (app.go); this file only does what needs Objective-C.
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#import <EventKit/EventKit.h>
#include "app.h"

extern void goMenuClicked(char *ident);
extern int goMenuState(char *ident);   // -1 no checkmark, 0 off, 1 on
extern void goScreensChanged(void);
extern void goDidWake(void);
extern void goDisplaysAsleep(int asleep);   // displays asleep or screen saver on: pages are throttled then

static void onMain(dispatch_block_t b) {
    if ([NSThread isMainThread]) b(); else dispatch_sync(dispatch_get_main_queue(), b);
}
static NSString *str(const char *s) { return s ? [NSString stringWithUTF8String:s] : @""; }
static char *cjson(id obj) {
    NSData *d = [NSJSONSerialization dataWithJSONObject:obj options:0 error:nil];
    if (!d) return strdup("null");
    char *out = malloc(d.length + 1);
    memcpy(out, d.bytes, d.length); out[d.length] = 0;
    return out;
}

// ---------------- menu bar ----------------

@interface TBDelegate : NSObject <NSMenuDelegate, WKNavigationDelegate>
@end

static NSStatusItem *statusItem;
static NSMutableDictionary<NSString *, NSWindow *> *barWindows;
static NSMutableDictionary<NSString *, NSString *> *wantURL;   // the page each bar should be showing
static NSMenu *rootMenu;
static NSMutableDictionary<NSString *, NSMenuItem *> *items;
static TBDelegate *delegate;

@implementation TBDelegate
- (void)clicked:(NSMenuItem *)item { goMenuClicked((char *)[item.representedObject UTF8String]); }
- (void)menuNeedsUpdate:(NSMenu *)menu {
    for (NSMenuItem *it in menu.itemArray) {
        if (![it.representedObject isKindOfClass:NSString.class]) continue;
        int s = goMenuState((char *)[it.representedObject UTF8String]);
        if (s >= 0) it.state = s ? NSControlStateValueOn : NSControlStateValueOff;
    }
}
- (void)screensChanged:(NSNotification *)n { goScreensChanged(); }
- (void)woke:(NSNotification *)n { goDisplaysAsleep(0); goDidWake(); }
- (void)slept:(NSNotification *)n { goDisplaysAsleep(1); }
- (void)saverOn:(NSNotification *)n { goDisplaysAsleep(1); }
- (void)saverOff:(NSNotification *)n { goDisplaysAsleep(0); }
// the web view's process can be killed under memory pressure: bring the page back
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)wv { [wv reload]; }
// the page couldn't load (server not up yet, a hiccup): try again shortly
- (void)retry:(WKWebView *)wv error:(NSError *)e {
    if (e.code == NSURLErrorCancelled) return;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 5 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        for (NSString *k in barWindows) {
            NSString *u = wantURL[k];
            if ((WKWebView *)barWindows[k].contentView == wv && u && barWindows[k].visible)
                [wv loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:u]]];
        }
    });
}
- (void)webView:(WKWebView *)wv didFailProvisionalNavigation:(WKNavigation *)nav withError:(NSError *)e { [self retry:wv error:e]; }
- (void)webView:(WKWebView *)wv didFailNavigation:(WKNavigation *)nav withError:(NSError *)e { [self retry:wv error:e]; }
@end

void tbInit(const void *png, int len, double w, double h) {
    [NSApplication sharedApplication];
    [NSApp setActivationPolicy:NSApplicationActivationPolicyAccessory];   // menu bar only, no Dock icon
    delegate = [TBDelegate new];
    items = [NSMutableDictionary new];
    statusItem = [[NSStatusBar systemStatusBar] statusItemWithLength:NSVariableStatusItemLength];
    NSImage *img = [[NSImage alloc] initWithData:[NSData dataWithBytes:png length:len]];
    img.size = NSMakeSize(w, h);
    img.template = YES;
    statusItem.button.image = img;
    statusItem.button.toolTip = @"Tickerbar";
    rootMenu = [NSMenu new];
    rootMenu.delegate = delegate;
    rootMenu.autoenablesItems = NO;
    statusItem.menu = rootMenu;
    [[NSNotificationCenter defaultCenter] addObserver:delegate selector:@selector(screensChanged:)
        name:NSApplicationDidChangeScreenParametersNotification object:nil];
    NSNotificationCenter *ws = [[NSWorkspace sharedWorkspace] notificationCenter];
    [ws addObserver:delegate selector:@selector(woke:) name:NSWorkspaceScreensDidWakeNotification object:nil];
    [ws addObserver:delegate selector:@selector(woke:) name:NSWorkspaceDidWakeNotification object:nil];
    [ws addObserver:delegate selector:@selector(slept:) name:NSWorkspaceScreensDidSleepNotification object:nil];
    [ws addObserver:delegate selector:@selector(slept:) name:NSWorkspaceWillSleepNotification object:nil];
    NSDistributedNotificationCenter *dn = [NSDistributedNotificationCenter defaultCenter];
    [dn addObserver:delegate selector:@selector(saverOn:) name:@"com.apple.screensaver.didstart" object:nil];
    [dn addObserver:delegate selector:@selector(saverOff:) name:@"com.apple.screensaver.didstop" object:nil];
    [dn addObserver:delegate selector:@selector(saverOn:) name:@"com.apple.screenIsLocked" object:nil];
    [dn addObserver:delegate selector:@selector(saverOff:) name:@"com.apple.screenIsUnlocked" object:nil];
}

void tbRun(void) { [NSApp run]; }
void tbQuit(void) { dispatch_async(dispatch_get_main_queue(), ^{ [NSApp terminate:nil]; }); }

void tbMenuAdd(const char *parent, const char *ident, const char *title, int kind) {
    NSString *p = str(parent), *i = str(ident), *t = str(title);
    onMain(^{
        NSMenu *m = p.length ? items[p].submenu : rootMenu;
        if (!m) return;
        if (kind == 2) { [m addItem:[NSMenuItem separatorItem]]; return; }
        NSMenuItem *it = [[NSMenuItem alloc] initWithTitle:t action:(kind <= 1 ? @selector(clicked:) : nil) keyEquivalent:@""];
        it.target = delegate;
        it.representedObject = i;
        if (kind == 3) {
            NSMenu *sub = [NSMenu new];
            sub.delegate = delegate;
            sub.autoenablesItems = NO;
            it.submenu = sub;
        }
        if (kind == 4) it.enabled = NO;
        [m addItem:it];
        if (i.length) items[i] = it;
    });
}

void tbMenuClear(const char *parent) {
    NSString *p = str(parent);
    onMain(^{ [items[p].submenu removeAllItems]; });
}

void tbMenuSet(const char *ident, const char *title, int enabled) {
    NSString *i = str(ident), *t = str(title);
    onMain(^{
        NSMenuItem *it = items[i];
        if (t.length) it.title = t;
        it.enabled = enabled != 0;
    });
}

// ---------------- the bar windows (one per bar display) ----------------

// A key that stays with a display: vendor-model-serial. Cheap panels often report no serial, so
// identical ones get their left-to-right place among their twins added ("…-0#2").
static NSDictionary<NSString *, NSScreen *> *screensByKey(void) {
    NSMutableDictionary *out = [NSMutableDictionary new];
    NSArray *sorted = [NSScreen.screens sortedArrayUsingComparator:^NSComparisonResult(NSScreen *a, NSScreen *b) {
        return a.frame.origin.x < b.frame.origin.x ? NSOrderedAscending : a.frame.origin.x > b.frame.origin.x ? NSOrderedDescending : NSOrderedSame;
    }];
    NSMutableDictionary<NSString *, NSNumber *> *seen = [NSMutableDictionary new];
    for (NSScreen *s in sorted) {
        CGDirectDisplayID d = [s.deviceDescription[@"NSScreenNumber"] unsignedIntValue];
        NSString *k = [NSString stringWithFormat:@"%u-%u-%u", CGDisplayVendorNumber(d), CGDisplayModelNumber(d), CGDisplaySerialNumber(d)];
        int n = seen[k].intValue + 1; seen[k] = @(n);
        out[n == 1 ? k : [NSString stringWithFormat:@"%@#%d", k, n]] = s;
    }
    return out;
}

char *tbScreens(void) {
    __block char *out = NULL;
    onMain(^{
        NSMutableArray *a = [NSMutableArray new];
        NSScreen *mainScreen = NSScreen.screens.firstObject;
        [screensByKey() enumerateKeysAndObjectsUsingBlock:^(NSString *k, NSScreen *s, BOOL *stop) {
            [a addObject:@{ @"key": k, @"name": s.localizedName, @"main": @(s == mainScreen),
                            @"x": @(s.frame.origin.x), @"y": @(s.frame.origin.y),
                            @"w": @(s.frame.size.width), @"h": @(s.frame.size.height) }];
        }];
        out = cjson(a);
    });
    return out;
}

static WKWebView *viewFor(NSString *key) { return (WKWebView *)barWindows[key].contentView; }

// the whole screen, except on the main screen, where the menu bar (and Tickerbar's own menu) stays reachable
static NSRect barFrame(NSScreen *s) {
    NSRect f = s.frame;
    if (s == NSScreen.screens.firstObject) f.size.height -= NSMaxY(s.frame) - NSMaxY(s.visibleFrame);
    return f;
}

void tbShowBar(const char *key, const char *url) {
    NSString *k = str(key), *u = str(url);
    dispatch_async(dispatch_get_main_queue(), ^{
        if (!barWindows) barWindows = [NSMutableDictionary new];
        if (!wantURL) wantURL = [NSMutableDictionary new];
        wantURL[k] = u;
        NSScreen *target = screensByKey()[k];
        NSWindow *w = barWindows[k];
        if (!target) { [w orderOut:nil]; return; }
        if (!w) {
            w = [[NSWindow alloc] initWithContentRect:barFrame(target) styleMask:NSWindowStyleMaskBorderless
                                              backing:NSBackingStoreBuffered defer:NO screen:target];
            w.releasedWhenClosed = NO;
            w.backgroundColor = NSColor.blackColor;
            w.hasShadow = NO;
            w.ignoresMouseEvents = YES;
            // above that screen's menu bar, on every Space, never part of window cycling
            w.level = NSMainMenuWindowLevel + 2;
            w.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces | NSWindowCollectionBehaviorStationary |
                                   NSWindowCollectionBehaviorIgnoresCycle | NSWindowCollectionBehaviorFullScreenAuxiliary;
            WKWebViewConfiguration *cfg = [WKWebViewConfiguration new];
            cfg.mediaTypesRequiringUserActionForPlayback = WKAudiovisualMediaTypeNone;
            WKWebView *wv = [[WKWebView alloc] initWithFrame:NSMakeRect(0, 0, target.frame.size.width, target.frame.size.height) configuration:cfg];
            wv.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
            wv.navigationDelegate = delegate;
            [wv setValue:@NO forKey:@"drawsBackground"];
            w.contentView = wv;
            barWindows[k] = w;
        }
        WKWebView *wv = viewFor(k);
        if (![wv.URL.absoluteString isEqualToString:u]) [wv loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:u]]];
        [w setFrame:barFrame(target) display:YES];
        [w orderFrontRegardless];
    });
}

// a hidden bar's page is emptied, so it stops fetching and animating; showing it loads the page again
void tbHideBar(const char *key) {
    NSString *k = str(key);
    dispatch_async(dispatch_get_main_queue(), ^{
        [barWindows[k] orderOut:nil];
        [viewFor(k) loadHTMLString:@"" baseURL:nil];
    });
}
// throw a bar's window and web view away; the next tbShowBar builds them fresh
void tbRecreateBar(const char *key) {
    NSString *k = str(key);
    dispatch_async(dispatch_get_main_queue(), ^{
        NSWindow *w = barWindows[k];
        if (!w) return;
        [viewFor(k) stopLoading];
        [w orderOut:nil];
        w.contentView = [NSView new];
        [barWindows removeObjectForKey:k];
    });
}

// another copy of Tickerbar running? (pid, or 0)
int tbOtherInstance(void) {
    NSString *bid = NSBundle.mainBundle.bundleIdentifier;
    if (!bid) return 0;
    for (NSRunningApplication *a in [NSRunningApplication runningApplicationsWithBundleIdentifier:bid])
        if (a.processIdentifier != getpid() && !a.terminated) return a.processIdentifier;
    return 0;
}

void tbReload(const char *key) {
    NSString *k = str(key);
    dispatch_async(dispatch_get_main_queue(), ^{
        for (NSString *x in barWindows) {
            if ((k.length && ![x isEqualToString:k]) || !barWindows[x].visible || !wantURL[x]) continue;   // hidden bars stay empty
            NSMutableURLRequest *r = [NSMutableURLRequest requestWithURL:[NSURL URLWithString:wantURL[x]]];
            r.cachePolicy = NSURLRequestReloadIgnoringLocalCacheData;
            [viewFor(x) loadRequest:r];   // the page it should show, even if an error page is up now
        }
    });
}
void tbLoad(const char *key, const char *url) {
    NSString *k = str(key), *u = str(url);
    dispatch_async(dispatch_get_main_queue(), ^{
        wantURL[k] = u;
        [viewFor(k) loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:u]]];
    });
}
void tbEval(const char *key, const char *js) {
    NSString *k = str(key), *j = str(js);
    dispatch_async(dispatch_get_main_queue(), ^{ [viewFor(k) evaluateJavaScript:j completionHandler:nil]; });
}

// ---------------- dialogs ----------------

void tbAlert(const char *title, const char *msg) {
    NSString *t = str(title), *m = str(msg);
    dispatch_async(dispatch_get_main_queue(), ^{
        [NSApp activateIgnoringOtherApps:YES];
        NSAlert *a = [NSAlert new];
        a.messageText = t; a.informativeText = m;
        [a runModal];
    });
}

int tbConfirm(const char *title, const char *msg, const char *ok, const char *cancel) {
    NSString *t = str(title), *m = str(msg), *o = str(ok), *c = str(cancel);
    __block int result = 0;
    onMain(^{
        [NSApp activateIgnoringOtherApps:YES];
        NSAlert *a = [NSAlert new];
        a.messageText = t; a.informativeText = m;
        [a addButtonWithTitle:o]; [a addButtonWithTitle:c];
        result = [a runModal] == NSAlertFirstButtonReturn;
    });
    return result;
}

// three buttons; returns 1, 2 or 3
int tbChoose(const char *title, const char *msg, const char *b1, const char *b2, const char *b3) {
    NSString *t = str(title), *m = str(msg), *x = str(b1), *y = str(b2), *z = str(b3);
    __block int result = 0;
    onMain(^{
        [NSApp activateIgnoringOtherApps:YES];
        NSAlert *a = [NSAlert new];
        a.messageText = t; a.informativeText = m;
        [a addButtonWithTitle:x]; [a addButtonWithTitle:y]; [a addButtonWithTitle:z];
        result = (int)([a runModal] - NSAlertFirstButtonReturn) + 1;
    });
    return result;
}

// a text field; NULL when cancelled, otherwise the caller frees
char *tbAsk(const char *title, const char *msg, const char *value) {
    NSString *t = str(title), *m = str(msg), *v = str(value);
    __block char *out = NULL;
    onMain(^{
        [NSApp activateIgnoringOtherApps:YES];
        NSAlert *a = [NSAlert new];
        a.messageText = t; a.informativeText = m;
        NSTextField *f = [[NSTextField alloc] initWithFrame:NSMakeRect(0, 0, 260, 24)];
        f.stringValue = v;
        a.accessoryView = f;
        [a addButtonWithTitle:@"OK"]; [a addButtonWithTitle:@"Cancel"];
        a.window.initialFirstResponder = f;
        if ([a runModal] == NSAlertFirstButtonReturn) out = strdup(f.stringValue.UTF8String);
    });
    return out;
}

void tbOpen(const char *pathOrURL) {
    NSString *s = str(pathOrURL);
    dispatch_async(dispatch_get_main_queue(), ^{
        NSURL *u = [s hasPrefix:@"/"] ? [NSURL fileURLWithPath:s] : [NSURL URLWithString:s];
        [[NSWorkspace sharedWorkspace] openURL:u];
    });
}

// ---------------- calendar + reminders ----------------

static EKEventStore *store;

static NSString *ekAccess(EKEntityType t) {
    switch ([EKEventStore authorizationStatusForEntityType:t]) {
        case EKAuthorizationStatusFullAccess: return @"granted";
        case EKAuthorizationStatusNotDetermined: return @"unknown";
        default: return @"denied";
    }
}

static NSString *hex(CGColorRef c) {
    if (!c) return @"#2f7bff";
    NSColor *n = [[NSColor colorWithCGColor:c] colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
    return [NSString stringWithFormat:@"#%02x%02x%02x", (int)(n.redComponent * 255), (int)(n.greenComponent * 255), (int)(n.blueComponent * 255)];
}

// people invited besides you (the organiser may or may not be listed among the attendees)
static long guests(EKEvent *e) {
    long n = 0;
    for (EKParticipant *a in e.attendees) if (!a.isCurrentUser && a.participantType == EKParticipantTypePerson) n++;
    return n;
}

void tbRequestEventKit(void) {
    if (!store) store = [EKEventStore new];
    [store requestFullAccessToEventsWithCompletion:^(BOOL g, NSError *e) {
        [store requestFullAccessToRemindersWithCompletion:^(BOOL g2, NSError *e2) {}];
    }];
}

char *tbAgendaJSON(void) {
    if (!store) store = [EKEventStore new];
    NSString *cal = ekAccess(EKEntityTypeEvent), *rem = ekAccess(EKEntityTypeReminder);
    NSISO8601DateFormatter *iso = [NSISO8601DateFormatter new];
    NSMutableArray *events = [NSMutableArray new], *reminders = [NSMutableArray new];
    if ([cal isEqualToString:@"granted"]) {
        NSDate *start = [[NSCalendar currentCalendar] startOfDayForDate:[NSDate date]];
        NSPredicate *p = [store predicateForEventsWithStartDate:start endDate:[start dateByAddingTimeInterval:3 * 86400] calendars:nil];
        for (EKEvent *e in [store eventsMatchingPredicate:p]) {
            if (e.status == EKEventStatusCanceled) continue;
            BOOL declined = NO;
            for (EKParticipant *a in e.attendees) if (a.isCurrentUser && a.participantStatus == EKParticipantStatusDeclined) declined = YES;
            if (declined) continue;
            [events addObject:@{ @"title": e.title ?: @"(no title)", @"start": [iso stringFromDate:e.startDate],
                                 @"end": [iso stringFromDate:e.endDate], @"all_day": @(e.allDay),
                                 @"calendar": e.calendar.title ?: @"", @"color": hex(e.calendar.CGColor), @"location": e.location ?: @"",
                                 @"guests": @(guests(e)) }];
        }
    }
    if ([rem isEqualToString:@"granted"]) {
        dispatch_semaphore_t done = dispatch_semaphore_create(0);
        [store fetchRemindersMatchingPredicate:[store predicateForIncompleteRemindersWithDueDateStarting:nil ending:nil calendars:nil]
                                    completion:^(NSArray<EKReminder *> *rs) {
            for (EKReminder *r in rs) {
                NSMutableDictionary *d = [@{ @"title": r.title ?: @"", @"list": r.calendar.title ?: @"",
                                             @"color": hex(r.calendar.CGColor), @"priority": @(r.priority) } mutableCopy];
                if (r.dueDateComponents) {
                    NSDate *due = [[NSCalendar currentCalendar] dateFromComponents:r.dueDateComponents];
                    if (due) { d[@"due"] = [iso stringFromDate:due]; d[@"due_has_time"] = @(r.dueDateComponents.hour != NSDateComponentUndefined); }
                }
                [reminders addObject:d];
            }
            dispatch_semaphore_signal(done);
        }];
        dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 10 * NSEC_PER_SEC));
    }
    return cjson(@{ @"calendar_access": cal, @"reminders_access": rem, @"events": events, @"reminders": reminders });
}

// ---------------- now playing ----------------

static NSDictionary *ask(NSString *app, NSString *art) {
    NSString *src = [NSString stringWithFormat:
        @"tell application \"%@\"\n"
         "  if player state is not playing then return \"\"\n"
         "  set t to current track\n"
         "  set d to duration of t\n"
         "  if d > 10000 then set d to d / 1000\n"
         "  return (name of t) & tab & (artist of t) & tab & (album of t) & tab & (player position as string) & tab & (d as string) & tab & %@\n"
         "end tell", app, art];
    src = [NSString stringWithFormat:@"with timeout of 3 seconds\n%@\nend timeout", src];   // a hung player mustn't stall us
    NSDictionary *err = nil;
    NSString *out = [[[NSAppleScript alloc] initWithSource:src] executeAndReturnError:&err].stringValue;
    NSArray *f = [out componentsSeparatedByString:@"\t"];
    if (out.length == 0 || f.count < 6) return nil;
    double (^num)(NSString *) = ^(NSString *s) { return [[s stringByReplacingOccurrencesOfString:@"," withString:@"."] doubleValue]; };
    return @{ @"playing": @YES, @"player": app, @"title": f[0], @"artist": f[1], @"album": f[2],
              @"position": @(num(f[3])), @"duration": @(num(f[4])), @"art": f[5] };
}

char *tbMusicJSON(void) {
    // NSAppleScript isn't thread-safe, so every call goes through this one queue — never the main
    // thread, where a player that doesn't answer would freeze the menu and the bars
    static dispatch_queue_t q;
    static dispatch_once_t once;
    dispatch_once(&once, ^{ q = dispatch_queue_create("tickerbar.applescript", DISPATCH_QUEUE_SERIAL); });
    __block NSDictionary *m = nil;
    dispatch_sync(q, ^{
        if ([NSRunningApplication runningApplicationsWithBundleIdentifier:@"com.spotify.client"].count)
            m = ask(@"Spotify", @"(artwork url of t)");
        if (!m && [NSRunningApplication runningApplicationsWithBundleIdentifier:@"com.apple.Music"].count)
            m = ask(@"Music", @"\"\"");
    });
    return cjson(m ?: @{ @"playing": @NO });
}
