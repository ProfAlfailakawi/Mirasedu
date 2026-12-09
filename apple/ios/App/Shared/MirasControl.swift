import AppIntents
import SwiftUI
import WidgetKit

// MARK: - Control Center: «مراقبة الاختبار» / «اختباري القادم»
//
// Compiled into the app and into the widget extension. The extension only draws the control; pressing it
// brings the app forward, and the app runs `perform()` there. The control's label never names an exam or a
// course (it can show on the Lock Screen); the target is decided by the signed-in role (MirasExamControl).

@available(iOS 18.0, *)
struct OpenMirasExamControlIntent: AppIntent {
    static let title: LocalizedStringResource = "افتح اختباري في مِراس"
    static let description: IntentDescription? = IntentDescription("للأستاذ: يفتح متابعة الاختبارات. للطالب: يفتح اختباره القادم. لا يبدأ الاختبار ولا يسلّم شيئاً.")
    /// iOS 18–25. From iOS 26 `supportedModes` below is the declaration the system reads.
    static let openAppWhenRun = true
    /// Siri and Shortcuts already offer «افتح اختباراً أو مشروعاً»; this one backs the control only.
    static let isDiscoverable = false

    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    init() {}

    func perform() async throws -> some IntentResult {
        #if !MIRAS_WIDGETS_EXTENSION
        await MainActor.run { MirasCompanion.shared.openExamControl() }
        #endif
        return .result()
    }
}

enum MirasControls {
    static let examKind = "com.dralfailakawi.miras.exam-control"

    /// After a new reading or a sign-out: the control's wording follows the role on the device.
    static func reload() {
        if #available(iOS 18.0, *) { ControlCenter.shared.reloadControls(ofKind: examKind) }
    }
}

// MARK: - Live Activity buttons

/// «إخفاء» inside the Live Activity: ends it on this device for the current exam or project only. The app
/// runs it (the extension compiles an empty body); it changes nothing on the server and starts no exam.
@available(iOS 17.0, *)
struct HideMirasLiveActivityIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "إخفاء النشاط الحي لمِراس"
    static let description: IntentDescription? = IntentDescription("يخفي العدّاد الحالي من شاشة القفل والجزيرة التفاعلية حتى النشاط التالي.")
    static let isDiscoverable = false

    init() {}

    func perform() async throws -> some IntentResult {
        #if !MIRAS_WIDGETS_EXTENSION && canImport(ActivityKit)
        await MainActor.run { MirasCompanion.shared.hideLiveForNow() }
        #endif
        return .result()
    }
}
