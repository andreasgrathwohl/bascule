import Capacitor
import WatchConnectivity

/// Brücke zwischen dem Training in der App (src/training/watch.ts) und der Uhr.
@objc(WatchPlugin)
class WatchPlugin: CAPPlugin, CAPBridgedPlugin, WCSessionDelegate {
    let identifier = "WatchPlugin"
    let jsName = "BasculeWatch"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "buzz", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise)
    ]
    private var state: String?

    override func load() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    // Der letzte Stand kommt auch an, wenn die Uhr-App erst später geöffnet wird; „sent“ macht jeden neu.
    private func push() {
        let s = WCSession.default
        guard let state, s.activationState == .activated, s.isPaired, s.isWatchAppInstalled else { return }
        try? s.updateApplicationContext(["state": state, "sent": Date().timeIntervalSince1970])
        if s.isReachable { s.sendMessage(["state": state], replyHandler: nil, errorHandler: nil) }
    }

    @objc func update(_ call: CAPPluginCall) {
        let text = call.getString("state") ?? "null"
        DispatchQueue.main.async {
            self.state = text
            if WCSession.isSupported() { self.push() }
            call.resolve()
        }
    }

    @objc func buzz(_ call: CAPPluginCall) {
        if WCSession.isSupported(), WCSession.default.isReachable {
            WCSession.default.sendMessage(["hint": call.getString("text") ?? ""], replyHandler: nil, errorHandler: nil)
        }
        call.resolve()
    }

    @objc func status(_ call: CAPPluginCall) {
        guard WCSession.isSupported() else { call.resolve(["paired": false, "installed": false]); return }
        call.resolve(["paired": WCSession.default.isPaired, "installed": WCSession.default.isWatchAppInstalled])
    }

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        DispatchQueue.main.async { self.push() }
    }
    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { session.activate() }
    func sessionWatchStateDidChange(_ session: WCSession) { DispatchQueue.main.async { self.push() } }
    func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        guard let c = message["command"] as? String, ["pause", "resume", "skip"].contains(c) else { return }
        notifyListeners("command", data: ["command": c])
    }
}

class BridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(WatchPlugin())
        bridge?.registerPluginInstance(PhonePlugin())
        bridge?.registerPluginInstance(ApplePlugin())
    }
}
