// Tickerbar Helper: a background app (no Dock icon) that reads the things macOS keeps
// behind a permission prompt and writes them as JSON for the tickerbar server:
//   .helper/events.json  calendar events (today + next 2 days) and open reminders, every 60s
//   .helper/music.json   what Spotify or Music is playing, every 2s
// Being its own app means the Calendar, Reminders and Automation prompts name
// "Tickerbar Helper" rather than a shell, and are asked once.
import AppKit
import EventKit
import Foundation

let outDir: URL = {
    // the app lives in <repo>/helper/build/Tickerbar Helper.app → write to <repo>/.helper
    let repo = Bundle.main.bundleURL.deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    let dir = repo.appendingPathComponent(".helper")
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    return dir
}()

func write(_ name: String, _ obj: Any) {
    guard let data = try? JSONSerialization.data(withJSONObject: obj, options: []) else { return }
    let tmp = outDir.appendingPathComponent(name + ".tmp")
    try? data.write(to: tmp)
    _ = try? FileManager.default.replaceItemAt(outDir.appendingPathComponent(name), withItemAt: tmp)
}

let iso = ISO8601DateFormatter()

func hex(_ c: CGColor?) -> String {
    guard let c = c, let rgb = c.converted(to: CGColorSpace(name: CGColorSpace.sRGB)!, intent: .defaultIntent, options: nil),
          let p = rgb.components, p.count >= 3 else { return "#2f7bff" }
    return String(format: "#%02x%02x%02x", Int(p[0] * 255), Int(p[1] * 255), Int(p[2] * 255))
}

// ---------------- calendar + reminders ----------------
let store = EKEventStore()
var calAccess = "unknown", remAccess = "unknown"

func status(_ type: EKEntityType) -> String {
    switch EKEventStore.authorizationStatus(for: type) {
    case .fullAccess, .authorized: return "granted"
    case .denied, .restricted: return "denied"
    case .writeOnly: return "denied"
    default: return "unknown"
    }
}

func requestAccess(then done: @escaping () -> Void) {
    store.requestFullAccessToEvents { _, _ in
        store.requestFullAccessToReminders { _, _ in
            calAccess = status(.event); remAccess = status(.reminder)
            done()
        }
    }
}

func refreshEvents() {
    calAccess = status(.event); remAccess = status(.reminder)
    var events: [[String: Any]] = []
    if calAccess == "granted" {
        let start = Calendar.current.startOfDay(for: Date())
        let end = start.addingTimeInterval(3 * 86400)
        let pred = store.predicateForEvents(withStart: start, end: end, calendars: nil)
        for e in store.events(matching: pred) where e.status != .canceled {
            // skip events I declined
            if let me = e.attendees?.first(where: { $0.isCurrentUser }), me.participantStatus == .declined { continue }
            events.append([
                "title": e.title ?? "(no title)",
                "start": iso.string(from: e.startDate), "end": iso.string(from: e.endDate),
                "all_day": e.isAllDay, "calendar": e.calendar.title, "color": hex(e.calendar.cgColor),
                "location": e.location ?? "",
            ])
        }
    }
    let finish: ([[String: Any]]) -> Void = { reminders in
        write("events.json", ["calendar_access": calAccess, "reminders_access": remAccess,
                              "updated": iso.string(from: Date()), "events": events, "reminders": reminders])
    }
    guard remAccess == "granted" else { return finish([]) }
    store.fetchReminders(matching: store.predicateForIncompleteReminders(withDueDateStarting: nil, ending: nil, calendars: nil)) { rs in
        let list = (rs ?? []).map { r -> [String: Any] in
            var d: [String: Any] = ["title": r.title ?? "", "list": r.calendar.title, "color": hex(r.calendar.cgColor),
                                    "priority": r.priority, "flagged": false]
            if let due = r.dueDateComponents, let date = Calendar.current.date(from: due) {
                d["due"] = iso.string(from: date)
                d["due_has_time"] = due.hour != nil
            }
            return d
        }
        DispatchQueue.main.async { finish(list) }
    }
}

// ---------------- now playing ----------------
func running(_ bundleID: String) -> Bool {
    !NSRunningApplication.runningApplications(withBundleIdentifier: bundleID).isEmpty
}

func ask(_ app: String, art: String) -> [String: Any]? {
    let src = """
    tell application "\(app)"
      if player state is not playing then return ""
      set t to current track
      set d to duration of t
      if d > 10000 then set d to d / 1000
      return (name of t) & tab & (artist of t) & tab & (album of t) & tab & (player position as string) & tab & (d as string) & tab & \(art)
    end tell
    """
    var err: NSDictionary?
    guard let out = NSAppleScript(source: src)?.executeAndReturnError(&err).stringValue, !out.isEmpty else { return nil }
    let f = out.components(separatedBy: "\t")
    guard f.count >= 6 else { return nil }
    let num = { (s: String) in Double(s.replacingOccurrences(of: ",", with: ".")) ?? 0 }
    return ["player": app, "title": f[0], "artist": f[1], "album": f[2],
            "position": num(f[3]), "duration": num(f[4]), "art": f[5]]
}

func refreshMusic() {
    var playing: [String: Any]? = nil
    if running("com.spotify.client") { playing = ask("Spotify", art: "(artwork url of t)") }
    if playing == nil && running("com.apple.Music") { playing = ask("Music", art: "\"\"") }
    var out: [String: Any] = ["playing": playing != nil, "updated": iso.string(from: Date())]
    if let p = playing { out.merge(p) { a, _ in a } }
    write("music.json", out)
}

// ---------------- run ----------------
let app = NSApplication.shared
app.setActivationPolicy(.prohibited) // background only, never in the Dock
requestAccess {
    DispatchQueue.main.async {
        refreshEvents()
        Timer.scheduledTimer(withTimeInterval: 60, repeats: true) { _ in refreshEvents() }
        NotificationCenter.default.addObserver(forName: .EKEventStoreChanged, object: store, queue: .main) { _ in refreshEvents() }
    }
}
refreshMusic()
Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { _ in refreshMusic() }
app.run()
