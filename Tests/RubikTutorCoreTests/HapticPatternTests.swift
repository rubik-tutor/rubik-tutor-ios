import XCTest
import RubikTutorCore

/// navigator.vibrate(pattern) -> Taptic Engine pulses.
/// The web app calls navigator.vibrate(5 + 10 * strength) when a magnet grabs a layer:
/// 5 ms for a light magnet up to 15 ms for a strong one.
final class HapticPatternTests: XCTestCase {
    func testOneDurationIsOnePulseNow() {
        XCTAssertEqual(HapticPattern.pulses(from: 15), [HapticPulse(delay: 0, intensity: 1)])
    }

    func testLongerVibrationFeelsStronger() {
        let light = HapticPattern.pulses(from: 5)[0].intensity
        let medium = HapticPattern.pulses(from: 11)[0].intensity
        let strong = HapticPattern.pulses(from: 15)[0].intensity
        XCTAssertLessThan(light, medium)
        XCTAssertLessThan(medium, strong)
        XCTAssertGreaterThanOrEqual(light, HapticPattern.minimumIntensity)   // still felt
        XCTAssertEqual(HapticPattern.pulses(from: 400)[0].intensity, 1)      // capped
    }

    func testAPatternAlternatesOnAndOff() {
        // [on, off, on, off, on] in ms: pulses start at 0, 10 + 50 = 60 and 60 + 10 + 50 = 120.
        let pulses = HapticPattern.pulses(from: [10, 50, 10, 50, 15])
        assertTimes(pulses.map(\.delay), [0, 0.06, 0.12])
        XCTAssertEqual(pulses.count, 3)
    }

    func testZeroOrNothingCancels() {
        XCTAssertEqual(HapticPattern.pulses(from: 0), [])
        XCTAssertEqual(HapticPattern.pulses(from: [Int]()), [])
        XCTAssertEqual(HapticPattern.pulses(from: [0, 100, 10]).count, 1)   // a 0 ms "on" is silent
    }

    func testGarbageFromThePageIsIgnored() {
        XCTAssertEqual(HapticPattern.pulses(from: "buzz"), [])
        XCTAssertEqual(HapticPattern.pulses(from: -20), [])
        XCTAssertEqual(HapticPattern.pulses(from: NSNull()), [])
        XCTAssertEqual(HapticPattern.pulses(from: true), [])          // vibrate(true) is not 1 ms
        XCTAssertEqual(HapticPattern.pulses(from: [10, true, 10] as [Any]), [])
    }

    func testPatternsAreBounded() {
        // A page cannot keep the motor busy: at most maxPulses pulses.
        let pulses = HapticPattern.pulses(from: Array(repeating: 10, count: 1000))
        XCTAssertEqual(pulses.count, HapticPattern.maxPulses)
    }

    func testMessagesArriveAsNSNumberFromWebKit() {
        // WKScriptMessage bodies are Foundation objects, not Swift Ints.
        XCTAssertEqual(HapticPattern.pulses(from: NSNumber(value: 15)).count, 1)
        XCTAssertEqual(HapticPattern.pulses(from: [NSNumber(value: 10), NSNumber(value: 20), NSNumber(value: 10)] as NSArray).count, 2)
    }
}

private func assertTimes(_ a: [TimeInterval], _ b: [TimeInterval], accuracy: Double = 1e-9,
                            file: StaticString = #filePath, line: UInt = #line) {
    XCTAssertEqual(a.count, b.count, file: file, line: line)
    for (x, y) in zip(a, b) { XCTAssertEqual(x, y, accuracy: accuracy, file: file, line: line) }
}
