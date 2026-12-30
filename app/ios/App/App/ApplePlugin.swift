import AuthenticationServices
import Capacitor
import CryptoKit
import LocalAuthentication

/// Anmelden mit Apple (src/data/apple.ts). Geprüft wird die Bestätigung erst auf dem eigenen Server.
@objc(ApplePlugin)
class ApplePlugin: CAPPlugin, CAPBridgedPlugin, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    let identifier = "ApplePlugin"
    let jsName = "BasculeApple"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "lockKind", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unlock", returnType: CAPPluginReturnPromise)
    ]
    private var waiting: CAPPluginCall?, controller: ASAuthorizationController?

    @objc func lockKind(_ call: CAPPluginCall) {
        let c = LAContext()
        var kind = c.canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) ? "Code" : ""
        if c.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil) { kind = c.biometryType == .faceID ? "Face ID" : "Touch ID" }
        call.resolve(["kind": kind])
    }
    /// Face ID, und wenn das nicht klappt, der Code des iPhones
    @objc func unlock(_ call: CAPPluginCall) {
        LAContext().evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "Bascule entsperren") { ok, _ in
            if ok { call.resolve() } else { call.reject("Nicht entsperrt.") }
        }
    }

    @objc func signIn(_ call: CAPPluginCall) {
        guard let nonce = call.getString("nonce") else { call.reject("Falscher Aufruf."); return }
        DispatchQueue.main.async {
            guard self.waiting == nil else { call.reject("Die Anmeldung ist schon offen."); return }
            let r = ASAuthorizationAppleIDProvider().createRequest()
            r.requestedScopes = [.fullName, .email]
            r.nonce = SHA256.hash(data: Data(nonce.utf8)).map { String(format: "%02x", $0) }.joined()
            let c = ASAuthorizationController(authorizationRequests: [r])
            c.delegate = self
            c.presentationContextProvider = self
            self.waiting = call
            self.controller = c
            c.performRequests()
        }
    }

    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor { bridge?.viewController?.view.window ?? ASPresentationAnchor() }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let c = authorization.credential as? ASAuthorizationAppleIDCredential, let data = c.identityToken, let token = String(data: data, encoding: .utf8) else { finish { $0.reject("Apple hat keine Bestätigung geschickt.") }; return }
        finish { $0.resolve(["token": token, "name": c.fullName?.givenName ?? ""]) }
    }
    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        let stopped = (error as? ASAuthorizationError)?.code == .canceled
        finish { $0.reject(stopped ? "Abgebrochen." : "Die Anmeldung bei Apple hat nicht geklappt. Ist auf dem iPhone eine Apple-ID angemeldet?") }
    }
    private func finish(_ f: (CAPPluginCall) -> Void) { let call = waiting; waiting = nil; controller = nil; if let call { f(call) } }
}
