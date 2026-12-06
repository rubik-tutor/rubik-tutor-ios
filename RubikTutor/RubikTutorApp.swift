import AVFoundation
import SwiftUI

@main
struct RubikTutorApp: App {
    init() {
        // The turn clicks are game sounds: they mix with the user's music and are
        // silenced by the Ring/Silent switch, like other games.
        try? AVAudioSession.sharedInstance().setCategory(.ambient)
    }

    var body: some Scene {
        WindowGroup {
            TutorWebView()
                // The page's own background (--paper in app.css), light and dark.
                .background(Color("Paper").ignoresSafeArea())
        }
    }
}
