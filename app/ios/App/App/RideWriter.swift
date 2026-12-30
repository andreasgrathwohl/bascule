// Schreibt einen Ritt vom iPhone in dem Format, das auch der Sensor schreibt (docs/FORMAT.md).
// Gegenstück zum Lesen: auswertung/src/recording.ts. Geprüft mit handy-pruefen.swift im iPhone-Bau.
import Foundation

struct PhoneFix {
    /// Sekunden derselben Uhr wie die Bewegung
    var time: Double
    var latitude: Double, longitude: Double, height: Double
    /// Meter; negativ = ungültig
    var placeError: Double
    /// m/s; negativ = unbekannt
    var speed: Double, speedError: Double
    /// Grad ab Norden, im Uhrzeigersinn; negativ = unbekannt
    var course: Double
}

final class RideWriter {
    static let rate = 240.0
    /// Längere Pausen zwischen zwei Messungen sind eine Lücke, kürzere werden gerade überbrückt.
    private static let gap = 0.05
    private static let page = 2048, head = 32, accScale: Float = 0.000488, gyroScale: Float = 0.07, tick = 21.75, base = 5_000_000.0
    private static let table: [UInt32] = (0..<256).map { n in (0..<8).reduce(UInt32(n)) { c, _ in c & 1 == 1 ? 0xedb8_8320 ^ (c >> 1) : c >> 1 } }

    private let session: UInt32, sport: UInt8, role: UInt8, unixMs: Double
    private let sink: (Data) throws -> Void
    private(set) var pages = 0
    /// Nur im Speicher: die angefangene Seite
    private var body = Data()
    private var begin: Double?, last: (time: Double, v: [Double])?, next = 0, clock = 0
    private var batch: [[Double]] = [], first = 0
    private var before: (time: Double, height: Double)?
    /// Je vier Proben gemittelt, für das Livebild: erste Probennummer und sechs Werte
    var live: ((Int, [Double]) -> Void)?
    private var mean: (first: Int, sum: [Double], n: Int)?

    init(session: UInt32, sport: UInt8, role: UInt8, unixMs: Double, sink: @escaping (Data) throws -> Void) {
        self.session = session; self.sport = sport; self.role = role; self.unixMs = unixMs; self.sink = sink
    }

    var seconds: Double { Double(next) / Self.rate }
    private var now: Double { Self.base + seconds * 1e6 }

    /// acc in g mit Schwerkraft, nach oben positiv; gyro in Grad/s
    func add(time: Double, acc: [Double], gyro: [Double]) throws {
        let v = acc + gyro
        guard let start = begin, let l = last else {
            begin = time; last = (time, v)
            try opening()
            try sample(v)
            return
        }
        guard time > l.time else { return }
        if time - l.time > Self.gap {
            try flush()
            next = max(next, Int(((time - start) * Self.rate).rounded(.up)))
            mean = nil
        }
        while start + Double(next) / Self.rate <= time {
            let t = start + Double(next) / Self.rate, k = min(1, max(0, (t - l.time) / (time - l.time)))
            try sample(time - l.time > Self.gap ? v : zip(l.v, v).map { $0 + ($1 - $0) * k })
        }
        last = (time, v)
    }

    func add(_ f: PhoneFix) throws {
        guard let start = begin, f.time >= start, f.placeError >= 0 else { return }
        // Steigen und Sinken nennt das Handy nicht: aus der Höhe, sonst fehlten der Auswertung die Hügel.
        var climb = 0.0
        if let b = before, f.time > b.time, f.time - b.time < 4 { climb = (f.height - b.height) / (f.time - b.time) }
        before = (f.time, f.height)
        let known = f.speed >= 0 && f.speedError >= 0, v = max(0, f.speed), way = max(0, f.course) * .pi / 180
        var d = Data()
        d.put(UInt64(Self.base + (f.time - start) * 1e6)); d.put(UInt64(0)); d.put(UInt32(0)); d.put(UInt32(0))
        d.put(Int32(f.longitude * 1e7)); d.put(Int32(f.latitude * 1e7)); d.put(Int32(max(-1e6, min(1e6, f.height * 1000)))); d.put(Self.mm(f.placeError)); d.put(UInt32(0))
        d.put(Int32(v * cos(way) * 1000)); d.put(Int32(v * sin(way) * 1000)); d.put(Int32(max(-1e5, min(1e5, -climb * 1000)))); d.put(known ? Self.mm(f.speedError) : UInt32(99_000))
        d.put(UInt8(f.placeError <= 50 ? 3 : 0)); d.put(UInt8(0)); d.put(UInt16(0))
        try put(5, d)
    }

    /// Ereignis, Nummern in recording.ts. Nach der Uhr, nicht nach der letzten Probe: Die kann in einer Lücke lange her sein.
    func note(_ code: UInt16, time: Double) throws {
        guard let start = begin else { return }
        let s = max(0, time - start)
        var d = Data()
        d.put(UInt64(Self.base + s * 1e6)); d.put(code); d.put(UInt16(0)); d.put(UInt32(0)); d.put(UInt32(s * Self.rate))
        try put(7, d)
    }

    func finish() throws {
        guard begin != nil else { return }
        try flush()
        var d = Data()
        d.put(UInt64(now)); d.put(UInt16(4)); d.put(UInt16(0)); d.put(UInt32(2)); d.put(UInt32(0))
        try put(7, d)
        try close()
    }

    private static func mm(_ m: Double) -> UInt32 { UInt32(min(4e6, max(0, m * 1000))) }

    private func opening() throws {
        var d = Data()
        d.put(role); d.put(sport); d.put(UInt16(Self.rate)); d.put(Self.accScale); d.put(Self.gyroScale); d.put(Self.accScale); d.put(Float(Self.tick))
        d.append(Data(count: 6)); d.append(contentsOf: Array("iPhone".utf8)); d.append(Data(count: 44 - d.count))
        try put(1, d)
        var t = Data()
        t.put(UInt64(Self.base)); t.put(UInt64(unixMs))
        try put(8, t)
    }

    private func sample(_ v: [Double]) throws {
        if next >= clock {
            try flush()
            let ticks = UInt32(truncatingIfNeeded: Int64((now / Self.tick).rounded()))
            var d = Data()
            d.put(UInt32(next)); d.put(ticks); d.put(ticks); d.put(UInt32(0)); d.put(UInt64(now))
            try put(4, d)
            clock = next + Int(Self.rate)
        }
        if batch.isEmpty { first = next }
        batch.append(v)
        if let live {
            var m = mean ?? (first: next, sum: [Double](repeating: 0, count: 6), n: 0)
            for i in 0..<6 { m.sum[i] += v[i] }
            m.n += 1
            if m.n == 4 { live(m.first, m.sum.map { $0 / 4 }); mean = nil } else { mean = m }
        }
        next += 1
        if batch.count == 32 { try flush() }
    }

    private func flush() throws {
        guard !batch.isEmpty else { return }
        var d = Data()
        d.put(UInt32(first)); d.put(UInt16(batch.count)); d.put(UInt16(0))
        for v in batch { for i in 0..<6 { d.put(Int16(max(-32768, min(32767, (v[i] / Double(i < 3 ? Self.accScale : Self.gyroScale)).rounded())))) } }
        batch.removeAll(keepingCapacity: true)
        try put(2, d)
    }

    private func put(_ type: UInt8, _ d: Data) throws {
        if Self.head + body.count + 4 + d.count > Self.page { try close() }
        body.put(type); body.put(UInt8(0)); body.put(UInt16(d.count)); body.append(d)
    }

    /// Nur ganze Seiten gehen in die Datei. Endet die App plötzlich, fehlt höchstens die letzte.
    private func close() throws {
        guard !body.isEmpty else { return }
        func top(_ crc: UInt32) -> Data {
            var d = Data()
            d.put(UInt32(0x5043_5342)); d.put(UInt8(1)); d.put(UInt8(0)); d.put(UInt16(body.count)); d.put(session); d.put(UInt32(pages)); d.put(UInt64(now)); d.put(UInt32(0)); d.put(crc)
            return d
        }
        var c = ~UInt32(0)
        for b in top(0) + body { c = Self.table[Int((c ^ UInt32(b)) & 255)] ^ (c >> 8) }
        var out = top(~c) + body
        out.append(Data(count: Self.page - out.count))
        try sink(out)
        pages += 1
        body = Data()
    }
}

private extension Data {
    mutating func put<T: FixedWidthInteger>(_ v: T) { Swift.withUnsafeBytes(of: v.littleEndian) { append(contentsOf: $0) } }
    mutating func put(_ v: Float) { put(v.bitPattern) }
}
