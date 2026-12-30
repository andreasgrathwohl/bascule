import Capacitor
import CoreLocation
import CoreMotion

/// Das iPhone als Sensor (src/sensor/phone.ts). Schreibt selbst in die Datei: Bei gesperrtem
/// Bildschirm hält iOS die Oberfläche an, das GPS im Hintergrund hält dieses Aufzeichnen wach.
@objc(PhonePlugin)
class PhonePlugin: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate {
    let identifier = "PhonePlugin"
    let jsName = "BasculePhone"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "prepare", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "server", returnType: CAPPluginReturnPromise)
    ]
    private let motion = CMMotionManager()
    private var places: CLLocationManager?
    private var asking: CAPPluginCall?
    // Alles Weitere gehört dieser Reihe.
    private let queue: OperationQueue = { let q = OperationQueue(); q.maxConcurrentOperationCount = 1; q.qualityOfService = .userInitiated; return q }()
    private var writer: RideWriter?, file: FileHandle?, name = "", failure: String?
    private var waiting: [[Double]] = [], first = 0, speed: Double?, speedAt = 0.0

    private let sender = Sender(folder: FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0])

    override func load() {
        sender.resume()
        NotificationCenter.default.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: nil) { [weak self] _ in self?.sender.resume() }
        DispatchQueue.main.async {
            let p = CLLocationManager()
            p.delegate = self
            p.desiredAccuracy = kCLLocationAccuracyBestForNavigation
            p.activityType = .fitness
            p.pausesLocationUpdatesAutomatically = false
            self.places = p
        }
    }

    private func access() -> [String: Any] {
        let s = places?.authorizationStatus ?? .notDetermined
        return ["motion": motion.isDeviceMotionAvailable, "place": s == .authorizedAlways || s == .authorizedWhenInUse, "precise": places?.accuracyAuthorization == .fullAccuracy]
    }

    /// Fragt nach dem Standort, falls noch nie gefragt wurde, und nennt, was erlaubt ist.
    @objc func prepare(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let p = self.places, p.authorizationStatus == .notDetermined else { call.resolve(self.access()); return }
            self.asking?.resolve(self.access())
            self.asking = call
            p.requestWhenInUseAuthorization()
        }
    }
    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        guard manager.authorizationStatus != .notDetermined else { return }
        asking?.resolve(access())
        asking = nil
    }

    @objc func start(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), name.range(of: "^[A-Za-z0-9-]+\\.bsc$", options: .regularExpression) != nil, let session = call.getInt("session"), session > 0 else { call.reject("Falscher Aufruf."); return }
        guard motion.isDeviceMotionAvailable else { call.reject("Dieses Gerät hat keinen Bewegungssensor."); return }
        let sport = UInt8(clamping: call.getInt("sport") ?? 0), role = UInt8(clamping: call.getInt("role") ?? 16)
        queue.addOperation {
            guard self.writer == nil else { call.reject("Es läuft schon eine Aufnahme."); return }
            do {
                let url = try FileManager.default.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true).appendingPathComponent(name)
                guard !FileManager.default.fileExists(atPath: url.path), FileManager.default.createFile(atPath: url.path, contents: nil, attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication]) else { call.reject("Die Aufnahme lässt sich nicht anlegen. Ist der Speicher voll?"); return }
                let file = try FileHandle(forWritingTo: url)
                let w = RideWriter(session: UInt32(truncatingIfNeeded: session), sport: sport, role: role, unixMs: Date().timeIntervalSince1970 * 1000) { [weak self] in try file.write(contentsOf: $0); self?.sender.more() }
                w.live = { [weak self] in self?.show($0, $1) }
                self.file = file; self.writer = w; self.name = name; self.failure = nil; self.waiting = []; self.speed = nil
                self.sender.begin(name)
            } catch { call.reject("Die Aufnahme lässt sich nicht anlegen: \(error.localizedDescription)"); return }
            DispatchQueue.main.async { self.listen(); call.resolve() }
        }
    }

    private func listen() {
        if let p = places, p.authorizationStatus == .authorizedAlways || p.authorizationStatus == .authorizedWhenInUse {
            p.allowsBackgroundLocationUpdates = true
            p.startUpdatingLocation()
        }
        motion.deviceMotionUpdateInterval = 0.01
        motion.startDeviceMotionUpdates(using: .xArbitraryZVertical, to: queue) { [weak self] m, _ in
            guard let self, let m, let w = self.writer else { return }
            // iOS zählt umgekehrt: Liegt das iPhone still, zeigt seine Schwerkraft nach unten.
            let a = [m.gravity.x + m.userAcceleration.x, m.gravity.y + m.userAcceleration.y, m.gravity.z + m.userAcceleration.z].map { -$0 }
            let g = [m.rotationRate.x, m.rotationRate.y, m.rotationRate.z].map { $0 * 180 / .pi }
            self.write { try w.add(time: m.timestamp, acc: a, gyro: g) }
        }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        let shift = ProcessInfo.processInfo.systemUptime - Date().timeIntervalSince1970
        queue.addOperation {
            guard let w = self.writer else { return }
            for l in locations {
                let t = l.timestamp.timeIntervalSince1970 + shift
                self.write { try w.add(PhoneFix(time: t, latitude: l.coordinate.latitude, longitude: l.coordinate.longitude, height: l.altitude, placeError: l.horizontalAccuracy, speed: l.speed, speedError: l.speedAccuracy, course: l.course)) }
                let good = l.speed >= 0 && l.speedAccuracy >= 0 && l.speedAccuracy <= 1.5
                self.speed = good ? l.speed * 60 : nil
                self.speedAt = t
            }
        }
    }
    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}

    /// Ein Schreibfehler beendet die Aufnahme; was schon in der Datei steht, bleibt.
    private func write(_ f: () throws -> Void) {
        do { try f() } catch {
            failure = "Der Speicher des iPhones ist voll. Die Aufnahme endete hier."
            _ = end()
            notifyListeners("ended", data: ["error": failure ?? ""])
        }
    }

    private func end() -> [String: Any] {
        let out: [String: Any] = ["pages": writer?.pages ?? 0, "seconds": writer?.seconds ?? 0, "error": failure ?? ""]
        writer = nil
        try? file?.close()
        file = nil
        sender.end()
        DispatchQueue.main.async { self.motion.stopDeviceMotionUpdates(); self.places?.stopUpdatingLocation(); self.places?.allowsBackgroundLocationUpdates = false }
        return out
    }

    @objc func stop(_ call: CAPPluginCall) {
        queue.addOperation {
            if let w = self.writer { do { try w.finish() } catch { self.failure = "Das Ende der Aufnahme ließ sich nicht speichern." } }
            call.resolve(self.end())
        }
    }

    @objc func status(_ call: CAPPluginCall) {
        queue.addOperation {
            let running = self.writer != nil, name = self.name, seconds = self.writer?.seconds ?? 0
            DispatchQueue.main.async { call.resolve(self.access().merging(["recording": running, "name": running ? name : "", "seconds": seconds]) { $1 }) }
        }
    }

    /// Mit address und key: speichern und ausprobieren. Immer: Stand nennen; den Schlüssel gibt es nie zurück.
    @objc func server(_ call: CAPPluginCall) {
        guard let address = call.getString("address") else { sender.state { call.resolve($0) }; return }
        guard address.isEmpty || address.hasPrefix("https://") else { call.reject("Die Adresse muss mit https:// beginnen."); return }
        sender.configure(address: address, key: call.getString("key") ?? "")
        if address.isEmpty { sender.state { call.resolve($0) }; return }
        sender.test { reason in if reason.isEmpty { self.sender.state { call.resolve($0) } } else { call.reject(reason) } }
    }

    // Viermal je Sekunde ans Livebild. Im Hintergrund hört niemand zu.
    private func show(_ index: Int, _ v: [Double]) {
        if waiting.isEmpty { first = index }
        // Nach einer Lücke neu beginnen, sonst rückten die Werte zusammen.
        if index != first + 4 * waiting.count { waiting = []; first = index }
        waiting.append(v)
        guard waiting.count >= 15 else { return }
        let fresh = ProcessInfo.processInfo.systemUptime - speedAt < 4
        let data: [String: Any] = ["first": first, "step": 4, "values": waiting, "seconds": writer?.seconds ?? 0, "speed": fresh ? (speed as Any? ?? NSNull()) : NSNull()]
        waiting = []
        DispatchQueue.main.async { if UIApplication.shared.applicationState != .background { self.notifyListeners("live", data: data) } }
    }
}
