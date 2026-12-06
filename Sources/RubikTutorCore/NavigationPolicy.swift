import Foundation

/// Where may the web view go? Pure, so it is unit-tested; WebView.swift applies it.
///
/// The app is the bundled site and nothing else: a link to the web (the GitHub repo,
/// say) opens in Safari, where the user has their tabs, passwords and back button.
public enum NavigationPolicy {
    public enum Decision: Equatable {
        case allow           // load it in the web view
        case openExternally  // hand it to iOS (Safari, Mail)
        case cancel          // ignore it
    }

    public static func decide(url: URL?, isMainFrame: Bool) -> Decision {
        guard let scheme = url?.scheme?.lowercased() else { return .cancel }
        switch scheme {
        case SiteResolver.scheme:
            return .allow
        case "about":                       // about:blank / srcdoc frames
            return .allow
        case "http", "https", "mailto", "tel":
            return isMainFrame ? .openExternally : .cancel
        default:                            // javascript:, file:, data:, unknown apps
            return .cancel
        }
    }
}
