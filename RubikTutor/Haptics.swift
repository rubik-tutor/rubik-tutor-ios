import Foundation
import UIKit
import WebKit

/// One tap of the Taptic Engine: when (seconds from now) and how hard (0...1).
struct HapticPulse: Equatable {
    let delay: TimeInterval
    let intensity: Double
}

/// Turns the argument of `navigator.vibrate(pattern)` into Taptic Engine pulses.
///
/// Safari on iOS has no `navigator.vibrate`, so on an iPhone browser the web app hides
/// its "Rung" (vibrate) switch. The app defines `navigator.vibrate` (NativeBridge.js)
/// and plays the pattern here. A phone motor is told *how long* to buzz; the Taptic
/// Engine plays short taps of a given *strength* instead, so duration becomes
/// intensity: 15 ms (the web app's strongest magnet) or more is a full-strength tap.
enum HapticPattern {
    static let fullStrengthMs = 15.0
    static let minimumIntensity = 0.35    // weaker taps are hard to feel at all
    static let maxPulses = 20

    /// `body`: a number (ms) or an array [on, off, on, ...] in ms, as a page passes them.
    static func pulses(from body: Any) -> [HapticPulse] {
        let pattern: [Double]
        if let number = milliseconds(body) {
            pattern = [number]
        } else if let array = body as? [Any] {
            pattern = array.compactMap(milliseconds)
            guard pattern.count == array.count else { return [] }   // not all numbers
        } else {
            return []
        }

        var pulses: [HapticPulse] = []
        var time = 0.0
        for (index, ms) in pattern.enumerated() {
            let isOn = index % 2 == 0
            if isOn && ms > 0 {
                guard pulses.count < maxPulses else { break }
                let strength = min(1, max(minimumIntensity, ms / fullStrengthMs))
                pulses.append(HapticPulse(delay: time / 1000, intensity: strength))
            }
            time += ms
        }
        return pulses
    }

    /// A non-negative duration in ms, or nil. Accepts Swift numbers and NSNumber
    /// (WebKit hands message bodies over as Foundation objects), but not Bool or String.
    private static func milliseconds(_ value: Any) -> Double? {
        guard let number = value as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID() else { return nil }
        let ms = number.doubleValue
        return ms.isFinite && ms >= 0 ? ms : nil
    }
}

/// Receives `window.webkit.messageHandlers.haptic.postMessage(pattern)` and plays it.
@MainActor
final class HapticPlayer: NSObject, WKScriptMessageHandler {
    static let messageName = "haptic"
    private let generator = UIImpactFeedbackGenerator(style: .rigid)   // a crisp "click"

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        play(HapticPattern.pulses(from: message.body))
    }

    func play(_ pulses: [HapticPulse]) {
        guard !pulses.isEmpty else { return }
        generator.prepare()                       // wake the engine: the first tap is on time
        for pulse in pulses {
            Task { @MainActor [generator] in
                if pulse.delay > 0 { try? await Task.sleep(nanoseconds: UInt64(pulse.delay * 1_000_000_000)) }
                generator.impactOccurred(intensity: CGFloat(pulse.intensity))
            }
        }
    }
}
