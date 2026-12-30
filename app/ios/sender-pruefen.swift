// Schickt eine wachsende Datei mit Sender.swift an den echten Empfänger. Ablauf in sender-pruefen.mjs.
import Foundation

@main
struct Check {
    static func main() throws {
        let arg = CommandLine.arguments, folder = URL(fileURLWithPath: arg[3]), name = "iphone-7.bsc", url = folder.appendingPathComponent(name)
        let store = UserDefaults(suiteName: "bascule.pruefung")!
        store.removePersistentDomain(forName: "bascule.pruefung")
        let s = Sender(folder: folder, store: store)
        func wait(_ what: String, _ good: ([String: Any]) -> Bool) {
            for _ in 0..<150 {
                let g = DispatchSemaphore(value: 0); var now: [String: Any] = [:]
                s.state { now = $0; g.signal() }
                g.wait()
                if good(now) { return }
                Thread.sleep(forTimeInterval: 0.1)
            }
            fatalError("\(what) kam nicht")
        }
        s.configure(address: arg[1], key: "falsch")
        let g = DispatchSemaphore(value: 0); var told = ""
        s.test { told = $0; g.signal() }
        g.wait()
        precondition(told == "Melde dich unter Mehr, Konto neu an.", told)
        s.configure(address: arg[1], key: arg[2])
        s.test { told = $0; g.signal() }
        g.wait()
        precondition(told == "", told)
        // Größer als ein Stück, damit mehrere nacheinander gehen
        var all = Data((0..<1_300_000).map { UInt8(truncatingIfNeeded: $0 &* 31 >> 3) })
        try all.write(to: url)
        s.begin(name); s.more()
        wait("Das erste Stück") { $0["state"] as? String == "ok" }
        let more = Data(repeating: 7, count: 5000), f = try FileHandle(forWritingTo: url)
        try f.seekToEnd(); try f.write(contentsOf: more); try f.close(); all.append(more)
        s.end()
        wait("Das Ende") { $0["pending"] as? Int == 0 }
        // Neuer Start ohne Gedächtnis: Der Server sagt, dass alles da ist.
        let again = Sender(folder: folder, store: store)
        again.begin(name); again.end()
        Thread.sleep(forTimeInterval: 1)
        try all.write(to: folder.appendingPathComponent("soll"))
    }
}
