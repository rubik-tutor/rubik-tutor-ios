import RubikTutorCore
import SwiftUI
import WebKit

/// The whole app: a web view showing the bundled site, plus the native pieces a
/// browser tab cannot have (Taptic Engine haptics, links opening in Safari, no zoom).
struct TutorWebView: UIViewRepresentable {
    /// Also used by the tests, so they run the site exactly as the app does.
    static func makeConfiguration(haptics: HapticPlayer, resolver: SiteResolver = .bundled) -> WKWebViewConfiguration {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(BundleSchemeHandler(resolver: resolver), forURLScheme: SiteResolver.scheme)
        // The turn sound ("xoạch") is Web Audio; let it play without a tap first.
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []

        let controller = config.userContentController
        controller.addUserScript(WKUserScript(source: NativeBridge.source, injectionTime: .atDocumentStart,
                                              forMainFrameOnly: true))
        controller.add(haptics, name: HapticPlayer.messageName)
        return config
    }

    @MainActor
    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        let haptics = HapticPlayer()

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            let url = action.request.url
            switch NavigationPolicy.decide(url: url, isMainFrame: action.targetFrame?.isMainFrame ?? true) {
            case .allow:
                decisionHandler(.allow)
            case .openExternally:
                if let url { UIApplication.shared.open(url) }
                decisionHandler(.cancel)
            case .cancel:
                decisionHandler(.cancel)
            }
        }

        /// target="_blank" / window.open: no second web view; web links go to Safari.
        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                     for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if let url = action.request.url, NavigationPolicy.decide(url: url, isMainFrame: true) == .openExternally {
                UIApplication.shared.open(url)
            }
            return nil
        }

        /// The camera scan (getUserMedia). The page is our own bundled site, so WebKit's
        /// per-site prompt would only repeat the system one (NSCameraUsageDescription):
        /// grant the camera, nothing else (there is no microphone use).
        func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                     initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                     decisionHandler: @escaping (WKPermissionDecision) -> Void) {
            decisionHandler(type == .camera ? .grant : .deny)
        }

        /// Under memory pressure iOS may kill the web content process; the page would
        /// turn blank. Reload it (the state is in localStorage only for preferences).
        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            webView.reload()
        }
    }

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let web = WKWebView(frame: .zero, configuration: Self.makeConfiguration(haptics: context.coordinator.haptics))
        web.navigationDelegate = context.coordinator
        web.uiDelegate = context.coordinator
        // Transparent until the page paints: the SwiftUI background (same colour as
        // the page) shows instead of a white flash.
        web.isOpaque = false
        web.backgroundColor = .clear
        web.scrollView.backgroundColor = .clear
        web.allowsBackForwardNavigationGestures = false
        #if DEBUG
        // Safari > Develop > Simulator: inspect the page like any web page.
        if #available(iOS 16.4, *) { web.isInspectable = true }
        #endif
        web.load(URLRequest(url: SiteResolver.startURL))
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {}
}

extension SiteResolver {
    /// The site bundled with the app (the `Site` folder reference in project.yml).
    static var bundled: SiteResolver {
        SiteResolver(root: Bundle.main.url(forResource: "Site", withExtension: nil)!)
    }
}

/// NativeBridge.js, read from the app bundle.
enum NativeBridge {
    static let source: String = {
        guard let url = Bundle(for: BundleMarker.self).url(forResource: "NativeBridge", withExtension: "js"),
              let text = try? String(contentsOf: url, encoding: .utf8) else {
            assertionFailure("NativeBridge.js is missing from the app bundle")
            return ""
        }
        return text
    }()

    private final class BundleMarker {}
}
