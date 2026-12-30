// Schickt laufende Aufnahmen Stück für Stück an den eigenen Server (server/server.mjs, docs/SERVER.md).
// Die Datei auf dem iPhone bleibt das Original: Ohne Netz geht es später an derselben Stelle weiter.
import Foundation

final class Sender {
    private static let piece = 512 * 1024, address = "bascule.server", key = "bascule.server.schluessel", open = "bascule.server.offen"
    private let queue = DispatchQueue(label: "bascule.sender"), folder: URL, store: UserDefaults, session: URLSession
    private var busy = false, running = "", at: [String: Int] = [:], tried = 0.0, failures = 0
    /// Klappte der letzte Versuch? nil = noch keiner
    private var good: Bool?, reason = ""

    init(folder: URL, store: UserDefaults = .standard) {
        self.folder = folder; self.store = store
        let c = URLSessionConfiguration.ephemeral
        c.timeoutIntervalForRequest = 20
        c.waitsForConnectivity = false
        session = URLSession(configuration: c)
    }

    private var pending: [String] { get { store.stringArray(forKey: Self.open) ?? [] } set { store.set(newValue, forKey: Self.open) } }

    /// Leere Adresse schaltet ab
    func configure(address: String, key: String) {
        queue.async {
            self.store.set(address, forKey: Self.address)
            self.store.set(key, forKey: Self.key)
            if address.isEmpty { self.pending = [] }
            self.good = nil; self.reason = ""; self.failures = 0; self.at = [:]
            self.next()
        }
    }

    func state(_ done: @escaping ([String: Any]) -> Void) {
        queue.async { done(["address": self.store.string(forKey: Self.address) ?? "", "pending": self.pending.count, "state": self.good.map { $0 ? "ok" : "error" } ?? "", "reason": self.reason]) }
    }

    /// Neue Aufnahme. Ohne Server geschieht nichts.
    func begin(_ name: String) { queue.async { guard !(self.store.string(forKey: Self.address) ?? "").isEmpty else { return }; self.running = name; self.pending = self.pending.filter { $0 != name } + [name] } }
    /// Es gibt Neues in der Datei. Höchstens alle fünf Sekunden, nach Fehlern seltener.
    func more() {
        queue.async {
            let wait = min(60, 5 * pow(2, Double(min(self.failures, 4))))
            if ProcessInfo.processInfo.systemUptime - self.tried >= wait { self.next() }
        }
    }
    func end() { queue.async { self.running = ""; self.failures = 0; self.next() } }
    /// Nach dem Öffnen der App: Liegengebliebenes nachholen
    func resume() { queue.async { self.failures = 0; self.next() } }

    private func next() {
        guard !busy, let address = store.string(forKey: Self.address), !address.isEmpty, let base = URL(string: address), base.scheme == "https" || base.host == "127.0.0.1", let key = store.string(forKey: Self.key) else { return }
        // Was gerade läuft, geht vor.
        let list = pending, order = list.contains(running) ? [running] + list.filter { $0 != running } : list
        for name in order {
            let url = folder.appendingPathComponent(name), from = at[name] ?? 0
            guard let file = try? FileHandle(forReadingFrom: url) else { pending = pending.filter { $0 != name }; continue }
            defer { try? file.close() }
            guard let size = try? file.seekToEnd(), from < Int(size) else {
                if name != running { pending = pending.filter { $0 != name } }
                continue
            }
            guard (try? file.seek(toOffset: UInt64(from))) != nil, let data = try? file.read(upToCount: Self.piece), !data.isEmpty else { continue }
            send(name, data, from, base, key)
            return
        }
    }

    private func send(_ name: String, _ data: Data, _ from: Int, _ base: URL, _ key: String) {
        var parts = URLComponents(url: base.appendingPathComponent("ritt").appendingPathComponent((name as NSString).deletingPathExtension), resolvingAgainstBaseURL: false)
        parts?.queryItems = [URLQueryItem(name: "ab", value: String(from))]
        guard let url = parts?.url else { return }
        var r = URLRequest(url: url)
        r.httpMethod = "POST"
        r.setValue("Bearer \(key)", forHTTPHeaderField: "Authorization")
        r.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")
        busy = true
        tried = ProcessInfo.processInfo.systemUptime
        session.uploadTask(with: r, from: data) { body, answer, error in
            self.queue.async {
                self.busy = false
                let code = (answer as? HTTPURLResponse)?.statusCode ?? 0
                let size = body.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }?["size"] as? Int
                // 409: Der Server hat schon mehr oder weniger, seine Größe gilt.
                if code == 200 || code == 409, let size {
                    self.at[name] = size
                    let stuck = code == 409 && size == from
                    self.good = !stuck; self.reason = stuck ? "Der Server antwortet unverständlich." : ""; self.failures = stuck ? self.failures + 1 : 0
                    let whole = (try? FileManager.default.attributesOfItem(atPath: self.folder.appendingPathComponent(name).path)[.size] as? Int) ?? 0
                    // Beim laufenden Ritt genügt der Takt von more(), außer es ist viel nachzuholen.
                    if !stuck && (name != self.running || whole - size > Self.piece) { self.next() }
                    return
                }
                // Der Ritt ist auf dem Server gelöscht, also auch hier nicht mehr gewollt.
                if code == 410 { self.pending = self.pending.filter { $0 != name }; if name == self.running { self.running = "" }; self.next(); return }
                self.failures += 1
                self.good = false
                self.reason = code == 401 ? "Melde dich unter Mehr, Konto neu an." : error != nil ? "Der Server ist nicht erreichbar." : "Der Server meldet Fehler \(code)."
                // Nach dem Ritt noch ein paar Versuche, danach beim nächsten Öffnen.
                if self.running.isEmpty && self.failures < 6 { self.queue.asyncAfter(deadline: .now() + 5 * Double(self.failures)) { self.next() } }
            }
        }.resume()
    }

    /// Adresse und Schlüssel ausprobieren, ohne einen Ritt zu schicken
    func test(_ done: @escaping (String) -> Void) {
        queue.async {
            guard let a = self.store.string(forKey: Self.address), let base = URL(string: a), let key = self.store.string(forKey: Self.key) else { done("Die Adresse stimmt nicht."); return }
            var r = URLRequest(url: base.appendingPathComponent("probe"))
            r.httpMethod = "POST"
            r.setValue("Bearer \(key)", forHTTPHeaderField: "Authorization")
            self.session.dataTask(with: r) { body, answer, error in
                let code = (answer as? HTTPURLResponse)?.statusCode ?? 0, ok = body.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }?["ok"] as? Bool ?? false
                done(ok ? "" : code == 401 ? "Melde dich unter Mehr, Konto neu an." : error != nil ? "Der Server ist nicht erreichbar." : "Dort antwortet kein Bascule-Server (\(code)).")
            }.resume()
        }
    }
}
