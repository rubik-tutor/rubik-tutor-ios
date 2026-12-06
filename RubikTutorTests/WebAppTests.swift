import RubikTutorCore
import WebKit
import XCTest
@testable import RubikTutor

/// End to end: the bundled site, served by our scheme handler, in a real WKWebView,
/// configured exactly as the app configures it.
@MainActor
final class WebAppTests: XCTestCase {
    private var window: UIWindow?
    private var web: WKWebView!

    /// Loads the site as the app does and waits until the cube is on screen.
    private func loadSite() async throws {
        let config = TutorWebView.makeConfiguration(haptics: HapticPlayer())
        // Record script errors from the first line of the page on.
        config.userContentController.addUserScript(WKUserScript(source: """
            window.__errors = [];
            addEventListener("error", (e) => __errors.push(String(e.message)));
            addEventListener("unhandledrejection", (e) => __errors.push(String(e.reason)));
            """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 844), configuration: config)
        // On screen, as in the app. A UIWindow must belong to the app's window scene to
        // be shown (iOS 13+); a web view in an unshown window counts as hidden, and
        // WebKit may then suspend its web content process mid-load.
        window?.isHidden = true
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        let window = scene.map { UIWindow(windowScene: $0) } ?? UIWindow()
        window.frame = web.frame
        window.addSubview(web)
        window.makeKeyAndVisible()
        self.window = window
        web.load(URLRequest(url: SiteResolver.startURL))
        try await waitFor("document.querySelectorAll('.cubie').length >= 26")
    }

    private func eval(_ script: String) async throws -> Any? {
        try await web.evaluateJavaScript(script)
    }

    private func waitFor(_ condition: String, timeout: TimeInterval = 90) async throws {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if (try? await eval("Boolean(\(condition))")) as? Bool == true { return }
            try await Task.sleep(nanoseconds: 200_000_000)
        }
        let state = try? await eval("location.href + ' ' + document.readyState + ' scripts=' + document.scripts.length")
        XCTFail("timed out waiting for: \(condition) (page: \(state ?? "?"))")
    }

    func testTheSitePaintsTheCubeWithoutScriptErrors() async throws {
        try await loadSite()
        let cubies = try await eval("document.querySelectorAll('.cubie').length") as? Int
        XCTAssertGreaterThanOrEqual(cubies ?? 0, 26)
        let errors = try await eval("JSON.stringify(window.__errors)") as? String
        XCTAssertEqual(errors, "[]")
    }

    func testTheSolverRunsAsAModuleWorkerFromTheAppScheme() async throws {
        try await loadSite()
        // The reason for the custom scheme: module workers do not load from file://.
        let answer = try await web.callAsyncJavaScript("""
            const worker = new Worker("static/engine/worker.js", { type: "module" });
            return await new Promise((ok, fail) => {
              worker.onmessage = (e) => ok(JSON.stringify(e.data));
              worker.onerror = (e) => fail(String(e.message || "worker error"));
              worker.postMessage({ id: 7, name: "state", payload: { scramble: "R U R' U'" } });
              setTimeout(() => fail("no answer from the worker"), 15000);
            });
            """, arguments: [:], in: nil, contentWorld: .page) as? String
        // {id, result} on success, {id, error} on failure (worker.js protocol).
        XCTAssertNotNil(answer)
        XCTAssertTrue(answer?.contains("\"id\":7") == true, answer ?? "nil")
        XCTAssertTrue(answer?.contains("\"result\":{") == true, answer ?? "nil")
        XCTAssertTrue(answer?.contains("\"valid\":true") == true, answer ?? "nil")
    }

    func testVibrationIsBridgedToTheTapticEngine() async throws {
        try await loadSite()
        // Safari on iOS has none; NativeBridge.js provides it, so the "Rung" switch shows.
        let ok = try await eval("typeof navigator.vibrate === 'function' && navigator.vibrate(12)") as? Bool
        XCTAssertEqual(ok, true)
    }

    func testPreferencesPersistInLocalStorage() async throws {
        try await loadSite()
        let value = try await eval("localStorage.setItem('ios-test', 'ok'); localStorage.getItem('ios-test')") as? String
        XCTAssertEqual(value, "ok")
    }

    func testCacheBustedAssetsAreServed() async throws {
        try await loadSite()
        // index.html links static/app.js?v=<hash>: the query must not break the lookup.
        let status = try await web.callAsyncJavaScript("""
            const src = document.querySelector('script[src*="app.js"]').getAttribute("src");
            return (await fetch(src)).status;
            """, arguments: [:], in: nil, contentWorld: .page) as? Int
        XCTAssertEqual(status, 200)
    }
}
