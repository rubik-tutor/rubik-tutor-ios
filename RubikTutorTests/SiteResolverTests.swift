import XCTest
@testable import RubikTutor

/// The app serves its bundled web site at rubik://app/… — these tests pin down which
/// URL maps to which file, and that nothing outside the site folder can be read.
final class SiteResolverTests: XCTestCase {
    private var root: URL!
    private var resolver: SiteResolver!

    override func setUpWithError() throws {
        root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: root.appendingPathComponent("static/engine"),
                                                withIntermediateDirectories: true)
        for path in ["index.html", "static/app.js", "static/engine/worker.js"] {
            try Data("x".utf8).write(to: root.appendingPathComponent(path))
        }
        // A file next to the site folder: it must stay unreachable.
        try Data("secret".utf8).write(to: root.deletingLastPathComponent().appendingPathComponent("secret.txt"))
        resolver = SiteResolver(root: root)
    }

    override func tearDownWithError() throws {
        try? FileManager.default.removeItem(at: root)
    }

    private func resolve(_ string: String) throws -> String {
        let file = try resolver.fileURL(for: URL(string: string)!)
        return String(file.standardizedFileURL.path.dropFirst(root.standardizedFileURL.path.count + 1))
    }

    func testTheRootServesIndexHtml() throws {
        XCTAssertEqual(try resolve("rubik://app/"), "index.html")
        XCTAssertEqual(try resolve("rubik://app"), "index.html")
        XCTAssertEqual(try resolve("rubik://app/index.html"), "index.html")
    }

    func testTheCacheBustingQueryIsIgnored() throws {
        // The site links assets as static/app.js?v=<content hash>.
        XCTAssertEqual(try resolve("rubik://app/static/app.js?v=0123456789"), "static/app.js")
        XCTAssertEqual(try resolve("rubik://app/static/engine/worker.js?v=abc#top"), "static/engine/worker.js")
    }

    func testOnlyOurOwnOriginIsServed() {
        XCTAssertThrowsError(try resolve("rubik://elsewhere/index.html")) {
            XCTAssertEqual($0 as? SiteResolver.Failure, .wrongOrigin)
        }
        XCTAssertThrowsError(try resolve("https://app/index.html")) {
            XCTAssertEqual($0 as? SiteResolver.Failure, .wrongOrigin)
        }
    }

    func testPathsCannotEscapeTheSiteFolder() {
        for attack in ["rubik://app/../secret.txt", "rubik://app/static/../../secret.txt",
                       "rubik://app/%2e%2e/secret.txt", "rubik://app/static/%2E%2E/%2E%2E/secret.txt"] {
            XCTAssertThrowsError(try resolve(attack), attack) { error in
                let failure = error as? SiteResolver.Failure
                XCTAssertTrue(failure == .outsideRoot || failure == .notFound, "\(attack): \(error)")
            }
        }
    }

    func testMissingFilesAndFoldersAreNotFound() {
        XCTAssertThrowsError(try resolve("rubik://app/nope.js")) {
            XCTAssertEqual($0 as? SiteResolver.Failure, .notFound)
        }
        XCTAssertThrowsError(try resolve("rubik://app/static")) {   // a folder, not a file
            XCTAssertEqual($0 as? SiteResolver.Failure, .notFound)
        }
    }

    func testContentTypes() {
        // Module scripts and module workers are refused unless served as JavaScript.
        XCTAssertEqual(SiteResolver.contentType(forExtension: "js"), "text/javascript; charset=utf-8")
        XCTAssertEqual(SiteResolver.contentType(forExtension: "html"), "text/html; charset=utf-8")
        XCTAssertEqual(SiteResolver.contentType(forExtension: "CSS"), "text/css; charset=utf-8")
        XCTAssertEqual(SiteResolver.contentType(forExtension: "png"), "image/png")
        XCTAssertEqual(SiteResolver.contentType(forExtension: "woff2"), "font/woff2")
        XCTAssertEqual(SiteResolver.contentType(forExtension: "weird"), "application/octet-stream")
    }

    func testTheStartURL() {
        XCTAssertEqual(SiteResolver.startURL.absoluteString, "rubik://app/index.html")
    }
}
