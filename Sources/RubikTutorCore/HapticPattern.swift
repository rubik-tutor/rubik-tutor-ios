import Foundation

/// One tap of the Taptic Engine: when (seconds from now) and how hard (0...1).
public struct HapticPulse: Equatable {
    public let delay: TimeInterval
    public let intensity: Double

    public init(delay: TimeInterval, intensity: Double) {
        self.delay = delay
        self.intensity = intensity
    }
}

/// Turns the argument of `navigator.vibrate(pattern)` into Taptic Engine pulses.
///
/// Safari on iOS has no `navigator.vibrate`, so on an iPhone browser the web app hides
/// its "Rung" (vibrate) switch. The app defines `navigator.vibrate` (NativeBridge.js)
/// and plays the pattern here. A phone motor is told *how long* to buzz; the Taptic
/// Engine plays short taps of a given *strength* instead, so duration becomes
/// intensity: 15 ms (the web app's strongest magnet) or more is a full-strength tap.
public enum HapticPattern {
    public static let fullStrengthMs = 15.0
    public static let minimumIntensity = 0.35    // weaker taps are hard to feel at all
    public static let maxPulses = 20

    /// `body`: a number (ms) or an array [on, off, on, ...] in ms, as a page passes them.
    public static func pulses(from body: Any) -> [HapticPulse] {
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
        guard !isBoolean(value), let number = value as? NSNumber else { return nil }
        let ms = number.doubleValue
        return ms.isFinite && ms >= 0 ? ms : nil
    }

    /// `vibrate(true)` is not a duration. On Apple platforms a JavaScript boolean
    /// arrives as an NSNumber that *is* a CFBoolean, so ask CoreFoundation. Elsewhere
    /// (Linux: CoreFoundation is not public) only a Swift Bool can be a boolean.
    private static func isBoolean(_ value: Any) -> Bool {
        #if canImport(Darwin)
        if let number = value as? NSNumber { return CFGetTypeID(number) == CFBooleanGetTypeID() }
        return false
        #else
        return value is Bool
        #endif
    }
}
