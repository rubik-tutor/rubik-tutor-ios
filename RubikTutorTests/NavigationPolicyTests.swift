import XCTest
@testable import RubikTutor

/// The web view shows our bundled site only; links to the web open in Safari.
final class NavigationPolicyTests: XCTestCase {
    private func decide(_ string: String, mainFrame: Bool = true) -> NavigationPolicy.Decision {
        NavigationPolicy.decide(url: URL(string: string), isMainFrame: mainFrame)
    }

    func testOurOwnPagesStayInTheApp() {
        XCTAssertEqual(decide("rubik://app/index.html"), .allow)
        XCTAssertEqual(decide("rubik://app/index.html#solve"), .allow)
        XCTAssertEqual(decide("about:blank", mainFrame: false), .allow)
    }

    func testWebLinksOpenInSafari() {
        XCTAssertEqual(decide("https://github.com/rubik-tutor"), .openExternally)
        XCTAssertEqual(decide("http://example.com"), .openExternally)
        XCTAssertEqual(decide("mailto:someone@example.com"), .openExternally)
    }

    func testFramesCannotPullInOtherSites() {
        XCTAssertEqual(decide("https://example.com", mainFrame: false), .cancel)
    }

    func testEverythingElseIsRefused() {
        XCTAssertEqual(decide("javascript:alert(1)"), .cancel)
        XCTAssertEqual(decide("file:///etc/hosts"), .cancel)
        XCTAssertEqual(NavigationPolicy.decide(url: nil, isMainFrame: true), .cancel)
    }
}
