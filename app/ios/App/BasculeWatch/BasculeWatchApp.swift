import SwiftUI

@main
struct BasculeWatchApp: App {
    @StateObject private var model = Model()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            RunView(model: model)
                .onAppear { model.start() }
                .onChange(of: phase) { _, new in if new == .active { model.stayAwake() } }
        }
    }
}

/// Dieselben Farben wie auf dem Handy: Farbe ist die geplante Gangart.
private func color(_ gait: String) -> Color {
    switch gait {
    case "trot": return Color(red: 0.18, green: 0.42, blue: 0.86)
    case "canter": return Color(red: 0.09, green: 0.17, blue: 0.42)
    default: return Color(red: 0.18, green: 0.27, blue: 0.44)
    }
}

struct RunView: View {
    @ObservedObject var model: Model

    var body: some View {
        if let t = model.training {
            TimelineView(.periodic(from: .now, by: 1)) { context in
                if let n = t.now(context.date.timeIntervalSince1970 * 1000) { running(t, n) } else { Text("Geschafft").font(.title2.bold()) }
            }
        } else {
            VStack(spacing: 8) {
                Text("Bascule").font(.title3.bold())
                Text("Starte ein Training auf dem iPhone und öffne dann Bascule hier.").font(.footnote).multilineTextAlignment(.center)
            }.padding()
        }
    }

    private func running(_ t: Training, _ n: Training.Now) -> some View {
        let p = t.phases[n.index], next = n.index + 1 < t.phases.count ? t.phases[n.index + 1] : nil, paused = t.pausedAt > 0
        return TabView {
            VStack(alignment: .leading, spacing: 0) {
                Text(paused ? "Pause" : p.stage).font(.footnote.weight(.semibold))
                Text(p.name).font(.system(size: 34, weight: .bold)).minimumScaleFactor(0.7).lineLimit(1)
                Text(clock(n.left)).font(.system(size: 62, weight: .bold).monospacedDigit()).minimumScaleFactor(0.6).lineLimit(1)
                Text(model.hint ?? (p.pace > 0 ? "Ziel \(Int(p.pace)) m/min" : next.map { "Danach \($0.name)" } ?? "Letzter Abschnitt")).font(.footnote).lineLimit(2)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            .padding(.horizontal, 6)
            .containerBackground(paused ? Color.gray.opacity(0.4) : color(p.gait), for: .tabView)

            VStack(spacing: 10) {
                Button(paused ? "Weiter" : "Pause") { model.send(paused ? "resume" : "pause") }
                Button("Überspringen") { model.send("skip") }
                if !model.reachable { Text("Kein Kontakt zum iPhone").font(.footnote) }
            }
            .disabled(!model.reachable)
            .containerBackground(Color.black, for: .tabView)
        }
        .tabViewStyle(.verticalPage)
    }
}
