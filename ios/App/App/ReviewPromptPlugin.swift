import Capacitor
import StoreKit
import UIKit

/// Apple's own rating prompt ("Enjoying BiteSync?"), for lib/native/reviewPrompt.ts.
///
/// The site decides when to ask (lib/native/reviewPromptRule.ts); iOS decides
/// whether the prompt appears: at most three times in 365 days, never in
/// TestFlight builds, and not if the person has turned off In-App Ratings &
/// Reviews. It doesn't report which, so this always resolves.
@objc(ReviewPromptPlugin)
public class ReviewPromptPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ReviewPromptPlugin"
    public let jsName = "ReviewPrompt"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "requestReview", returnType: CAPPluginReturnPromise),
    ]

    @objc func requestReview(_ call: CAPPluginCall) {
        Task { @MainActor in
            if let scene = self.bridge?.viewController?.view.window?.windowScene {
                if #available(iOS 16.0, *) {
                    AppStore.requestReview(in: scene)
                } else {
                    SKStoreReviewController.requestReview(in: scene)
                }
            }
            call.resolve()
        }
    }
}
