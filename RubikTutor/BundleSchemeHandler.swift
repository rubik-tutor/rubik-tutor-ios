import Foundation
import RubikTutorCore
import WebKit

/// Serves `rubik://app/…` from the site bundled in the app (see SiteResolver for why a
/// custom scheme). The web view asks; we answer like a tiny web server: status code,
/// Content-Type, bytes. Everything is local, so the app works without a network.
@MainActor
final class BundleSchemeHandler: NSObject, WKURLSchemeHandler {
    private let resolver: SiteResolver

    init(resolver: SiteResolver) {
        self.resolver = resolver
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else {
            task.didFailWithError(URLError(.badURL))
            return
        }
        // The files are small (the whole site is ~220 KB) and answered at once, so the
        // task cannot be stopped half-way (see the method below).
        do {
            let file = try resolver.fileURL(for: url)
            let data = try Data(contentsOf: file)
            respond(task, url: url, status: 200, data: data,
                    contentType: SiteResolver.contentType(forExtension: file.pathExtension))
        } catch {
            respond(task, url: url, status: 404, data: Data("not found".utf8), contentType: "text/plain; charset=utf-8")
        }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
        // Nothing to cancel: start(_:) has already answered synchronously.
    }

    private func respond(_ task: WKURLSchemeTask, url: URL, status: Int, data: Data, contentType: String) {
        let headers = [
            "Content-Type": contentType,
            "Content-Length": String(data.count),
            // The files only change with an app update; the site's ?v=<hash> links
            // already make each version's URLs unique.
            "Cache-Control": "no-cache",
        ]
        let response = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers)!
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }
}
