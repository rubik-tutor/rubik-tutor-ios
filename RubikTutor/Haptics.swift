import RubikTutorCore
import UIKit
import WebKit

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
