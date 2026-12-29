import Foundation
import WatchConnectivity
import WatchKit

/// Empfängt den Stand vom iPhone, zählt selbst weiter und tippt bei jedem Wechsel ans Handgelenk.
@MainActor
final class Model: NSObject, ObservableObject {
    @Published private(set) var training: Training?
    @Published private(set) var hint: String?
    @Published private(set) var reachable = false

    private var watcher = Watcher()
    private var timer: Timer?
    private var hintAt = Date.distantPast
    // Hält die App auch bei gesenktem Arm wach, höchstens eine Stunde.
    private var wake: WKExtendedRuntimeSession?

    func start() {
        guard WCSession.isSupported(), timer == nil else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
        timer = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.beat() }
        }
    }

    /// Verlängern darf nur eine App, die gerade zu sehen ist.
    func stayAwake() {
        guard let t = training, t.now(Self.ms) != nil else { return }
        if let w = wake, w.state == .running || w.state == .scheduled { return }
        let w = WKExtendedRuntimeSession()
        w.start()
        wake = w
    }

    static var ms: Double { Date().timeIntervalSince1970 * 1000 }

    private func beat() {
        if hint != nil, Date().timeIntervalSince(hintAt) > 8 { hint = nil }
        guard let t = training, let b = watcher.step(t, Self.ms) else { return }
        play(b)
        if b == .done { training = nil; wake?.invalidate(); wake = nil }
    }

    private func play(_ b: Buzz) {
        let device = WKInterfaceDevice.current()
        switch b {
        case .soon: device.play(.click)
        case .done: device.play(.success)
        case .change:
            device.play(.notification)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.9) { device.play(.notification) }
        }
    }

    fileprivate func take(_ text: String) {
        let new = Training.read(text), old = training
        guard new != old else { return }
        // Den Wechsel, den die Uhr eben selbst gemeldet hat, nicht doppelt melden.
        let was = old?.now(Self.ms)?.index, now = new?.now(Self.ms)?.index
        training = now == nil ? nil : new
        guard let t = training else { wake?.invalidate(); wake = nil; return }
        if old == nil || t.phases != old?.phases { watcher.reset(); _ = watcher.step(t, Self.ms); play(.change) }
        else if was != now { watcher.reset(); _ = watcher.step(t, Self.ms); play(.change) }
        if WKApplication.shared().applicationState == .active { stayAwake() }
    }

    fileprivate func nudge(_ text: String) {
        hint = text
        hintAt = Date()
        WKInterfaceDevice.current().play(.retry)
    }

    /// Nur mit Verbindung: Ein verspätetes „Weiter“ würde das falsche Intervall überspringen.
    func send(_ command: String) {
        guard WCSession.default.isReachable else { return }
        WCSession.default.sendMessage(["command": command], replyHandler: nil, errorHandler: nil)
    }

    fileprivate func connection(_ on: Bool) { reachable = on }
}

extension Model: WCSessionDelegate {
    nonisolated func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        let text = session.receivedApplicationContext["state"] as? String, on = session.isReachable
        Task { @MainActor in self.connection(on); if let text { self.take(text) } }
    }
    nonisolated func sessionReachabilityDidChange(_ session: WCSession) {
        let on = session.isReachable
        Task { @MainActor in self.connection(on) }
    }
    nonisolated func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) {
        guard let text = context["state"] as? String else { return }
        Task { @MainActor in self.take(text) }
    }
    nonisolated func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        let state = message["state"] as? String, hint = message["hint"] as? String
        Task { @MainActor in
            if let state { self.take(state) }
            if let hint { self.nudge(hint) }
        }
    }
}
