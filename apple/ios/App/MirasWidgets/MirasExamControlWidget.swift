import AppIntents
import SwiftUI
import WidgetKit

/// Control Center, the Lock Screen and the Action button: one press opens the exam screen for the role.
@available(iOS 18.0, *)
struct MirasExamControlWidget: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: MirasControls.examKind, provider: RoleProvider()) { isTeacher in
            ControlWidgetButton(action: OpenMirasExamControlIntent()) {
                Label(MirasExamControl.title(isTeacher: isTeacher), systemImage: MirasExamControl.symbol(isTeacher: isTeacher))
            }
        }
        .displayName("اختباري في مِراس")
        .description("للأستاذ: مراقبة الاختبار. للطالب: اختباره القادم.")
    }

    /// The stored reading's role (nothing else is read): false → the student wording.
    struct RoleProvider: ControlValueProvider {
        var previewValue: Bool { false }
        func currentValue() async throws -> Bool { MirasExamControl.isTeacher(MirasShared.readBriefing()) }
    }
}
