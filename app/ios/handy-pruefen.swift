// Schreibt mit RideWriter einen bekannten Ritt; handy-pruefen.mjs liest ihn mit der Auswertung der App.
// Aus app/ios: swiftc App/App/RideWriter.swift handy-pruefen.swift -parse-as-library -o /tmp/handy && /tmp/handy /tmp/handy.bsc && node handy-pruefen.mjs /tmp/handy.bsc
import Foundation

@main
struct Check {
    static func main() throws {
        var out = Data()
        let w = RideWriter(session: 1_798_000_000, sport: 3, role: 16, unixMs: 1_798_000_000_000) { out.append($0) }
        var shown = 0
        w.live = { i, v in precondition(i >= 0 && v.count == 6); shown += 1 }
        // 120 s Trab links mit 216 m/min nach Osten, 100 Messungen je Sekunde, von 60 bis 63 s nichts.
        for k in 0..<12_000 {
            let t = Double(k) * 0.01
            if t >= 60 && t < 63 { continue }
            let a = 2 * Double.pi * 2.6 * t
            try w.add(time: 1000 + t, acc: [0.1 * cos(a), 0, 1 + 0.6 * sin(a)], gyro: [25 * sin(a / 2), 6 * sin(a), 19])
            if k == 3000 { try w.note(7, time: 1000 + t) }
            if k == 9000 { try w.note(8, time: 1000 + t) }
            if k % 100 == 50 { try w.add(PhoneFix(time: 1000 + t, latitude: 45, longitude: -30 + t * 3.6 / (111_195 * cos(45 * Double.pi / 180)), height: 400 + t * 0.2, placeError: 4, speed: 3.6, speedError: 0.4, course: 90)) }
        }
        try w.finish()
        precondition(out.count == w.pages * 2048 && shown > 6900, "\(out.count) \(w.pages) \(shown)")
        try out.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
    }
}
