import Foundation

/// Maps a URL of the app's own origin (`rubik://app/…`) to a file of the bundled site.
///
/// Why a custom scheme and not `file://`? The web app loads its solver as a *module*
/// Web Worker (`new Worker(url, {type: "module"})`) and WebKit refuses module scripts
/// from `file://` (their origin is opaque, so the module CORS check fails). Serving the
/// same files from a custom scheme gives the page a real origin: modules, workers and
/// `localStorage` (saved skin and feel preferences) all work, offline.
///
/// This type is pure (no WebKit), so the security rules are unit-tested:
/// only our origin, and never a path outside the site folder.
struct SiteResolver {
    static let scheme = "rubik"
    static let host = "app"
    static let startURL = URL(string: "\(scheme)://\(host)/index.html")!

    enum Failure: Error, Equatable {
        case wrongOrigin   // another scheme or host
        case outsideRoot   // "..": an attempt to read outside the site folder
        case notFound      // no such file (or a folder)
    }

    /// The folder holding index.html and static/.
    let root: URL

    /// The site bundled with the app (the `Site` folder reference in project.yml).
    static var bundled: SiteResolver {
        SiteResolver(root: Bundle.main.url(forResource: "Site", withExtension: nil)!)
    }

    func fileURL(for url: URL) throws -> URL {
        guard url.scheme?.lowercased() == Self.scheme, url.host?.lowercased() == Self.host else {
            throw Failure.wrongOrigin
        }
        // url.path is percent-decoded ("%2e%2e" -> "..") and has no query or fragment:
        // the ?v=<hash> cache-busting parameter is simply ignored.
        var path = url.path
        if path.isEmpty || path.hasSuffix("/") { path += "index.html" }

        let base = root.standardizedFileURL
        let file = base.appendingPathComponent(path).standardizedFileURL   // resolves ".."
        guard file.path.hasPrefix(base.path + "/") else { throw Failure.outsideRoot }

        var isFolder: ObjCBool = false
        guard FileManager.default.fileExists(atPath: file.path, isDirectory: &isFolder), !isFolder.boolValue else {
            throw Failure.notFound
        }
        return file
    }

    /// The Content-Type header for a file extension. Text gets an explicit UTF-8
    /// charset: the site is in Vietnamese.
    static func contentType(forExtension ext: String) -> String {
        switch ext.lowercased() {
        case "html", "htm": return "text/html; charset=utf-8"
        case "js", "mjs": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json": return "application/json; charset=utf-8"
        case "svg": return "image/svg+xml"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "woff2": return "font/woff2"
        case "woff": return "font/woff"
        default: return "application/octet-stream"
        }
    }
}
