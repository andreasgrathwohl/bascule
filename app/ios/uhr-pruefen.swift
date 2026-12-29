// Prüft den Ablauf der Uhr ohne Xcode, aus app/ios: swiftc App/BasculeWatch/Plan.swift uhr-pruefen.swift -parse-as-library -o /tmp/uhr && /tmp/uhr
import Foundation

@main
struct Check {
    static func main() {
        let json = #"{"phases":[{"gait":"walk","kind":"warm","seconds":60,"pace":0,"round":0,"rounds":2},{"gait":"canter","kind":"work","seconds":120,"pace":400,"round":1,"rounds":2},{"gait":"walk","kind":"rest","seconds":15,"pace":0,"round":1,"rounds":2}],"index":0,"since":1000,"pausedAt":0}"#
        var t = Training.read(json)!, w = Watcher(), said: [String] = []
        precondition(Training.read("null") == nil)
        for s in 0...210 { if let b = w.step(t, 1000 + Double(s) * 1000) { said.append("\(s) \(b)") } }
        precondition(said == ["50 soon", "60 change", "170 soon", "180 change", "195 done"], "\(said)")
        precondition(t.now(1000 + 90_000) == .init(index: 1, left: 90))
        precondition(t.now(1000 + 195_000) == nil)
        precondition(t.end == 196_000)
        t.pausedAt = 31_000
        precondition(t.now(900_000) == .init(index: 0, left: 30))
        precondition(w.step(t, 900_000) == nil)
        precondition(clock(59.2) == "1:00" && clock(9) == "0:09")
        print("ok, Ablauf der Uhr")
    }
}
