import Foundation

// MARK: - The wrist's words (every string the watch app and its faces can show)
//
// Arabic first, with English. Short plain lines for a glance; clock times in Latin digits. KINDS, TIMES and COUNTS only: no name, no
// course, no title of an exam or a project, no question, no answer, no mark, no grade, no note, no money. The wrist never says more
// than the Lock Screen card does («exam», «project»; never which one).

struct MirasWatchText: Equatable {
    let arabic: Bool

    static var current: MirasWatchText { MirasWatchText(arabic: WatchKitWords.isArabic()) }

    var appName: String { arabic ? "مِراس" : "Miras" }

    /// The kit's shared lines (the clock, «آخر تحديث», «س من ص», «على الآيفون فقط»); the seven states are Miras's own below.
    var kit: WatchKitWords {
        WatchKitWords(arabic: arabic, appName: appName, nothingToday: nothingSoon, nothingShort: nothingShort, dayDone: nothingSoon, holiday: nothingSoon)
    }

    // MARK: States (the kit's seven, in Miras's nouns)

    var waiting: String { arabic ? "افتح مِراس على الآيفون" : "Open Miras on your iPhone" }
    var waitingDetail: String { arabic ? "تصل بياناتك إلى الساعة بعد أول فتح." : "Your data comes over after you open it once." }
    var signedOut: String { arabic ? "سجّل الدخول من تطبيق الآيفون" : "Sign in on the iPhone app" }
    var stale: String { arabic ? "لم تصل قراءة اليوم بعد" : "Today's reading hasn't arrived" }
    var staleDetail: String { arabic ? "افتح مِراس على الآيفون ليصل." : "Open Miras on your iPhone to bring it over." }
    var openOnPhone: String { arabic ? "افتح مِراس على الآيفون" : "Open Miras on your iPhone" }
    var openOnPhoneDetail: String { arabic ? "هذا الدور يُتابَع من الآيفون." : "This role is followed on the iPhone." }
    var openPhoneShort: String { kit.openPhoneShort }
    var openToRefresh: String { arabic ? "افتح مِراس على الآيفون للتحديث" : "Open Miras on your iPhone to refresh" }
    var handoff: String { kit.openOnPhone }

    func lastUpdate(_ when: String) -> String { kit.lastUpdate(when) }

    func lines(title: String, detail: String? = nil, footnote: String? = nil) -> WatchKitWords.Lines {
        WatchKitWords.Lines(title: title, detail: detail, footnote: footnote)
    }

    // MARK: Kinds

    func kindName(_ kind: MirasWristKind) -> String {
        switch kind {
        case .exam: return arabic ? "اختبار" : "Exam"
        case .project: return arabic ? "مشروع" : "Project"
        case .extended: return arabic ? "تمديد" : "Extension"
        }
    }

    // MARK: Student

    var nothingSoon: String { arabic ? "لا مواعيد قريبة" : "Nothing due soon" }
    var nothingShort: String { arabic ? "لا مواعيد" : "Nothing due" }
    var myDeadlines: String { arabic ? "مواعيدي" : "My deadlines" }
    var timeIsOver: String { arabic ? "انتهى الوقت" : "Time is over" }
    var openNow: String { arabic ? "مفتوح الآن" : "Open now" }
    var sitting: String { arabic ? "اختبار جارٍ" : "Exam in progress" }
    var timeLeft: String { arabic ? "الوقت المتبقي" : "Time left" }
    var returned: String { arabic ? "أُرجع لك" : "Returned to you" }
    var handedIn: String { arabic ? "تم التسليم" : "Handed in" }

    /// «مشروع · 5 ساعات» / "Project · 5 hours left": a kind and how long is left.
    func dueLine(_ kind: MirasWristKind, remaining: TimeInterval) -> String {
        "\(kindName(kind)) · \(span(remaining))"
    }

    /// «اختبار · يُفتح بعد 40 دقيقة» / "Exam · opens in 40 minutes".
    func opensLine(_ kind: MirasWristKind, until: TimeInterval) -> String {
        arabic ? "\(kindName(kind)) · يُفتح بعد \(span(until))" : "\(kindName(kind)) · opens in \(span(until))"
    }

    /// «أعد التسليم خلال 5 ساعات» / "Hand it in again within 5 hours".
    func returnedLine(remaining: TimeInterval) -> String {
        arabic ? "أعد التسليم خلال \(span(remaining))" : "Hand it in again within \(span(remaining))"
    }

    /// The coarse count the faces use («5 ساعات» / "5 h"; days from two days).
    func span(_ seconds: TimeInterval) -> String { WatchDeadline.coarse(seconds, words: kit) }

    /// The tightest count for a round face: «5س» · «20د» · «3ي» / "5h" · "20m" · "3d".
    func compact(_ seconds: TimeInterval) -> String {
        let r = max(seconds, 0)
        let n: Int
        let unit: String
        if r >= 2 * 24 * 3600 { n = Int(r / (24 * 3600)); unit = arabic ? "ي" : "d" }
        else if r >= 3600 { n = Int(r / 3600); unit = arabic ? "س" : "h" }
        else { n = max(Int((r / 60).rounded(.up)), 1); unit = arabic ? "د" : "m" }
        return "\(n)\(unit)"
    }

    // MARK: Teacher

    /// «ينتظر التصحيح: 12» / "12 to mark".
    func gradingLine(_ n: Int) -> String { arabic ? "ينتظر التصحيح: \(WatchWaiting.shown(n))" : "\(WatchWaiting.shown(n)) to mark" }
    func lateLine(_ n: Int) -> String { arabic ? "\(n) متأخرة" : "\(n) late" }
    var examRunning: String { arabic ? "اختبار جارٍ" : "Exam in progress" }
    func examOpensAt(_ clock: String) -> String { arabic ? "اختبار يبدأ \(clock)" : "Exam starts \(clock)" }
    func examClosesAt(_ clock: String) -> String { arabic ? "يُغلق \(clock)" : "Closes \(clock)" }

    /// «22 يختبرون» / "22 sitting".
    func sittingLine(_ n: Int) -> String {
        if arabic {
            switch n {
            case 1: return "واحد يختبر"
            case 2: return "اثنان يختبران"
            case 3...10: return "\(n) يختبرون"
            default: return "\(n) يختبر"
            }
        }
        return "\(n) sitting"
    }

    /// «تنبيه واحد» · «تنبيهان» · «3 تنبيهات» / "1 alert" · "3 alerts".
    func alertsLine(_ n: Int) -> String {
        if arabic {
            switch n {
            case 1: return "تنبيه واحد"
            case 2: return "تنبيهان"
            case 3...10: return "\(n) تنبيهات"
            default: return "\(n) تنبيهاً"
            }
        }
        return n == 1 ? "1 alert" : "\(n) alerts"
    }

    /// «سلّم 18 من 30» / "18 of 30 handed in".
    func handedInLine(_ n: Int, of total: Int) -> String {
        if total > 0 { return arabic ? "سلّم \(n) من \(total)" : "\(n) of \(total) handed in" }
        return arabic ? "سلّم \(n)" : "\(n) handed in"
    }

    // MARK: Supervisor

    func requestsLine(_ n: Int) -> String { arabic ? "طلبات منتظرة: \(WatchWaiting.shown(n))" : "\(WatchWaiting.shown(n)) requests waiting" }
    var nothingWaiting: String { arabic ? "لا شيء بانتظارك" : "Nothing waiting" }
    var requestsTitle: String { arabic ? "الطلبات" : "Requests" }

    // MARK: Widget gallery and the Action button

    var faceName: String { arabic ? "مِراس" : "Miras" }
    var faceDescription: String { arabic ? "أقرب موعد لك أو ما ينتظرك." : "Your nearest deadline, or what waits for you." }
    var stackName: String { arabic ? "مواعيدي" : "My deadlines" }
    var stackDescription: String { arabic ? "بطاقة ترتفع في المجموعة الذكية حين يقترب موعد أو يحتاجك شيء." : "A card the Smart Stack raises when a deadline nears or something needs you." }
    var actionTitle: String { arabic ? "افتح الموعد" : "Open the deadline" }
    var actionDescription: String { arabic ? "يعرض الشاشة المناسبة على الآيفون." : "Offers the matching screen to the iPhone." }
}
