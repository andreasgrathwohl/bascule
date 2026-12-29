// Ablauf auf der Uhr. Gleiche Regel wie src/training/coach.ts: Es zählt nur die Uhrzeit,
// deshalb stimmt die Anzeige auch, wenn das Handy außer Reichweite ist.
import Foundation

struct Phase: Codable, Equatable {
    var gait: String
    var kind: String
    var seconds: Double
    /// m/min, 0 = ohne Vorgabe
    var pace: Double
    var round: Int
    var rounds: Int

    var name: String { ["walk": "Schritt", "trot": "Trab", "canter": "Galopp"][gait] ?? gait }
    var stage: String {
        switch kind {
        case "work": return "Intervall \(round) von \(rounds)"
        case "rest": return "Erholen"
        case "cool": return "Ausreiten"
        default: return "Aufwärmen"
        }
    }
}

struct Training: Codable, Equatable {
    var phases: [Phase]
    var index: Int
    /// Beginn des Abschnitts, Millisekunden seit 1970
    var since: Double
    /// 0 = läuft
    var pausedAt: Double

    struct Now: Equatable {
        var index: Int
        var left: Double
    }

    /// Wo das Training gerade steht. nil = vorbei
    func now(_ ms: Double) -> Now? {
        var at = since, i = index
        let t = pausedAt > 0 ? pausedAt : ms
        while i >= 0 && i < phases.count {
            let end = at + phases[i].seconds * 1000
            if t < end { return Now(index: i, left: min(phases[i].seconds, (end - t) / 1000)) }
            at = end
            i += 1
        }
        return nil
    }

    /// Ende des ganzen Trainings, Millisekunden seit 1970
    var end: Double { since + phases.dropFirst(max(0, index)).reduce(0) { $0 + $1.seconds } * 1000 }

    static func read(_ text: String) -> Training? {
        guard let t = try? JSONDecoder().decode(Training.self, from: Data(text.utf8)), !t.phases.isEmpty else { return nil }
        return t
    }
}

enum Buzz: Equatable { case change, soon, done }

/// Meldet jeden Wechsel und die Vorwarnung genau einmal.
struct Watcher {
    private var last: Int?
    private var warned: Int?

    mutating func reset() { last = nil; warned = nil }

    mutating func step(_ training: Training, _ ms: Double) -> Buzz? {
        guard training.pausedAt == 0 else { return nil }
        guard let n = training.now(ms) else {
            defer { last = training.phases.count }
            return last == nil || last == training.phases.count ? nil : .done
        }
        defer { last = n.index }
        if let l = last, l != n.index { return .change }
        if n.left <= 10, training.phases[n.index].seconds > 20, warned != n.index {
            warned = n.index
            return .soon
        }
        return nil
    }
}

func clock(_ seconds: Double) -> String {
    let s = Int(seconds.rounded(.up))
    return "\(s / 60):" + (s % 60 < 10 ? "0" : "") + "\(s % 60)"
}
