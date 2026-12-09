import AppKit
import SwiftUI
import WebKit

// MARK: - Root: sidebar + detail

struct MacRoot: View {
    @ObservedObject var model: ShellModel
    @ObservedObject var engine: MacWebEngine
    @ObservedObject private var native = MirasNative.shared
    @AppStorage("miras.sidebarShown") private var sidebarShown = true
    @State private var visibility: NavigationSplitViewVisibility = .all
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    /// A proctored exam or a Safe Exam Browser session: the page publishes no destinations while a
    /// session exists. Nothing native may distract the student or sit beside the proctoring UI.
    private var lockWanted: Bool { model.pageReady && !model.signedIn && native.info != nil }
    /// Applied only once the state has held for a moment: a page that is still opening after sign-in
    /// has a session and no sections yet for an instant, and the sidebar must not blink for it.
    @State private var examLocked = false

    var body: some View {
        NavigationSplitView(columnVisibility: $visibility) {
            MacSidebar(model: model, engine: engine, examLocked: examLocked)
                .navigationSplitViewColumnWidth(min: 228, ideal: 268, max: 340)
        } detail: {
            MacDetail(model: model, engine: engine, examLocked: examLocked)
        }
        .navigationSplitViewStyle(.balanced)
        .onAppear {
            visibility = sidebarShown ? .all : .detailOnly
            model.start()
        }
        .onChange(of: visibility) { _, new in
            if !examLocked { sidebarShown = new != .detailOnly }
        }
        .task(id: lockWanted) {
            guard lockWanted else { examLocked = false; return }
            try? await Task.sleep(nanoseconds: 1_500_000_000)
            if !Task.isCancelled { examLocked = true }
        }
        .onChange(of: examLocked) { _, locked in
            withAnimation(KitMotion.animation(.easeInOut(duration: 0.25), reduce: reduceMotion)) {
                visibility = locked ? .detailOnly : (sidebarShown ? .all : .detailOnly)
            }
        }
        .sheet(item: $engine.popup) { popup in
            MacPopupSheet(popup: popup, engine: engine)
                .environment(\.layoutDirection, .rightToLeft)
        }
    }
}

// MARK: - Sidebar

struct MacSidebar: View {
    @ObservedObject var model: ShellModel
    @ObservedObject var engine: MacWebEngine
    var examLocked = false
    @ObservedObject private var native = MirasNative.shared
    @ObservedObject private var companion = MirasCompanion.shared

    var body: some View {
        Group {
            if model.signedIn {
                List(selection: Binding(get: { model.selection }, set: { model.choose($0) })) {
                    Section {
                        MacIdentityCard(info: native.info)
                            .listRowInsets(EdgeInsets(top: 6, leading: 4, bottom: 10, trailing: 4))
                            .listRowSeparator(.hidden)
                            .selectionDisabled()
                    }
                    Section(model.sectionTitle) {
                        ForEach(model.destinations) { item in
                            MacSidebarRow(item: item).tag(Optional(item.id))
                        }
                    }
                    Section("الحساب") {
                        // These two open over the page (the page's own search and account sheet), so a
                        // second click must open them again: they are buttons, not only selectable rows.
                        if model.canSearch { overPage(ShellScript.searchID, "بحث سريع") }
                        overPage(ShellScript.accountID, "الحساب والإعدادات")
                    }
                }
                .listStyle(.sidebar)
                .safeAreaInset(edge: .bottom, spacing: 0) {
                    if let briefing = companion.briefing { MacGlanceCard(briefing: briefing, model: model).padding(12) }
                }
            } else {
                MacWelcomePanel(engine: engine, restoring: examLocked)
            }
        }
        .navigationTitle("مِراس")
    }

    private func overPage(_ id: String, _ label: String) -> some View {
        Button { model.choose(id) } label: {
            MacSidebarRow(item: ShellNavItem(id: id, label: label, badge: 0), neutral: true)
        }
        .buttonStyle(.plain)
        .tag(Optional(id))
    }
}

/// One row of the sidebar: the destination's glyph on a quiet tile, its name, and its badge.
struct MacSidebarRow: View {
    let item: ShellNavItem
    var neutral = false
    @State private var hovering = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: ShellSymbols.symbol(for: item.id))
                .font(.system(size: 11.5, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 24, height: 24)
                .background(RoundedRectangle(cornerRadius: 6.5, style: .continuous).fill((neutral ? Color.gray : MirasBrand.indigo).gradient))
                .shadow(color: (neutral ? Color.black : MirasBrand.indigo).opacity(hovering ? 0.28 : 0), radius: 5, y: 2)
                .scaleEffect(hovering && !reduceMotion ? 1.06 : 1)
                .accessibilityHidden(true)
            Text(item.label).lineLimit(1)
            Spacer(minLength: 6)
            if item.badge > 0 {
                Text(verbatim: item.badge > 99 ? "99+" : "\(item.badge)")
                    .font(.caption2.weight(.bold).monospacedDigit())
                    .padding(.horizontal, 6).padding(.vertical, 1.5)
                    .background(Capsule().fill(KitTheme.brand))
                    .foregroundStyle(.white)
                    .accessibilityLabel("\(item.badge) جديدة")
            }
        }
        .padding(.vertical, 2)
        .contentShape(Rectangle())
        .onHover { hovering = $0 }
        .animation(reduceMotion ? nil : .spring(response: 0.3, dampingFraction: 0.75), value: hovering)
    }
}

/// Who is signed in, as the session itself says (never typed, never cached from another account).
struct MacIdentityCard: View {
    let info: MirasSessionInfo?

    private var role: String {
        switch info?.role {
        case .student: return "طالب"
        case .teacher: return "أستاذ"
        case .admin: return "مشرف"
        case nil: return ""
        }
    }
    private var line: String {
        guard let info else { return "" }
        return info.role == .student ? info.userId : (info.email.isEmpty ? info.userId : info.email)
    }

    var body: some View {
        HStack(spacing: 11) {
            Image(nsImage: NSApp.applicationIconImage)
                .resizable().interpolation(.high).scaledToFit()
                .frame(width: 40, height: 40)
                .shadow(color: MirasBrand.deep.opacity(0.25), radius: 6, y: 3)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    Text("مِراس").font(.system(.headline, design: .rounded).weight(.bold))
                    if !role.isEmpty { KitChip(text: role, tint: KitTheme.accent) }
                    if info?.isDemo == true { KitChip(text: "تجريبي", tint: KitTheme.warning) }
                }
                if !line.isEmpty {
                    Text(verbatim: line).font(.caption).foregroundStyle(.secondary)
                        .lineLimit(1).truncationMode(.middle)
                        .environment(\.layoutDirection, .leftToRight)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }
}

/// «الآن»: the last reading the native screens made for this person — what is next, and the two
/// numbers that matter. Real data only: with no reading yet the card is simply absent.
struct MacGlanceCard: View {
    let briefing: MirasBriefing
    @ObservedObject var model: ShellModel
    @State private var hovering = false
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var target: String? {
        let wanted = briefing.role == "student" ? "alerts" : "submissions"
        return model.destinations.contains { $0.id == wanted } ? wanted : nil
    }

    var body: some View {
        let focus = briefing.focus(at: Date())
        Button {
            if let target { model.choose(target) }
        } label: {
            VStack(alignment: .leading, spacing: 9) {
                HStack(spacing: 6) {
                    Circle().fill(focus?.running == true ? KitTheme.success : KitTheme.accent).frame(width: 6, height: 6)
                    Text(focus?.running == true ? "يجري الآن" : "التالي").font(.caption2.weight(.semibold)).foregroundStyle(.secondary)
                    Spacer()
                }
                if let focus {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(focus.item.title).font(.system(.subheadline, design: .rounded).weight(.semibold)).lineLimit(2)
                        Text(focus.item.detail).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                    }
                } else {
                    Text("لا نشاط موقوت قادم").font(.subheadline).foregroundStyle(.secondary)
                }
                Divider().opacity(0.6)
                HStack(alignment: .top, spacing: 10) {
                    counter(briefing.primaryCount, briefing.primaryLabel, strong: briefing.primaryCount > 0)
                    counter(briefing.secondaryCount, briefing.secondaryLabel, strong: false)
                }
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 13, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 13, style: .continuous)
                .strokeBorder(LinearGradient(colors: [KitTheme.accent.opacity(hovering ? 0.55 : 0.28), KitTheme.separator.opacity(0.5)],
                                             startPoint: .top, endPoint: .bottom), lineWidth: 0.8))
            .shadow(color: .black.opacity(scheme == .dark ? 0.35 : 0.08), radius: hovering ? 14 : 8, y: hovering ? 6 : 3)
            .offset(y: hovering && !reduceMotion ? -1 : 0)
        }
        .buttonStyle(.plain)
        .disabled(target == nil)
        .onHover { hovering = $0 }
        .animation(reduceMotion ? nil : .easeOut(duration: 0.18), value: hovering)
        .accessibilityElement(children: .combine)
        .accessibilityHint(target == nil ? "" : "يفتح القسم")
    }

    private func counter(_ value: Int, _ label: String, strong: Bool) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(verbatim: "\(value)").font(KitTheme.number(.title3)).foregroundStyle(strong ? KitTheme.accent : KitTheme.textPrimary)
                .contentTransition(.numericText())
            Text(label).font(.caption2).foregroundStyle(.secondary).lineLimit(2).fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: - Brand backdrop (the web's own «live» wash: indigo, sky and emerald over deep indigo)

struct MacBrandBackdrop: View {
    var body: some View {
        ZStack {
            LinearGradient(colors: [MirasBrand.deep, Color(red: 0.11, green: 0.10, blue: 0.34), MirasBrand.indigo.opacity(0.92)],
                           startPoint: .topTrailing, endPoint: .bottomLeading)
            GeometryReader { g in
                let side = max(g.size.width, g.size.height)
                ZStack {
                    Circle().fill(Color(red: 99 / 255, green: 102 / 255, blue: 241 / 255).opacity(0.55))
                        .frame(width: side * 0.9).blur(radius: side * 0.16)
                        .position(x: g.size.width * 0.85, y: g.size.height * 0.08)
                    Circle().fill(Color(red: 14 / 255, green: 165 / 255, blue: 233 / 255).opacity(0.30))
                        .frame(width: side * 0.7).blur(radius: side * 0.18)
                        .position(x: g.size.width * 0.05, y: g.size.height * 0.55)
                    Circle().fill(Color(red: 16 / 255, green: 185 / 255, blue: 129 / 255).opacity(0.20))
                        .frame(width: side * 0.6).blur(radius: side * 0.2)
                        .position(x: g.size.width * 0.75, y: g.size.height * 1.02)
                }
            }
            // A fine ruled grain, like exam paper: gives the wash depth without a picture.
            Canvas { context, size in
                var path = Path()
                var y: CGFloat = 0
                while y < size.height { path.move(to: CGPoint(x: 0, y: y)); path.addLine(to: CGPoint(x: size.width, y: y)); y += 28 }
                context.stroke(path, with: .color(.white.opacity(0.035)), lineWidth: 1)
            }
        }
        .drawingGroup()
        .accessibilityHidden(true)
    }
}

// MARK: - Signed out: the sidebar's welcome panel (sign-in itself is the page, in the detail column)

struct MacWelcomePanel: View {
    @ObservedObject var engine: MacWebEngine
    /// A session exists but the page lists no sections: a proctored exam is on screen.
    var restoring: Bool

    var body: some View {
        ZStack {
            MacBrandBackdrop().ignoresSafeArea()
            VStack(alignment: .leading, spacing: 18) {
                Spacer(minLength: 8)
                Image(nsImage: NSApp.applicationIconImage)
                    .resizable().interpolation(.high).scaledToFit()
                    .frame(width: 64, height: 64)
                    .shadow(color: .black.opacity(0.35), radius: 14, y: 8)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 6) {
                    Text("مِراس").font(.system(size: 30, weight: .bold, design: .rounded))
                    Text("منصة تعليمية للطالب والمعلم").font(.callout).opacity(0.82)
                }
                VStack(alignment: .leading, spacing: 12) {
                    if restoring {
                        hint("lock.shield", "جلسة مراقبة", "أثناء الاختبار المراقب تُعرض الصفحة وحدها بلا أقسام جانبية.")
                    } else {
                        hint("person.badge.key", "سجّل الدخول من الصفحة", "بكلمة المرور أو بمفتاح المرور، كما في الموقع تماماً.")
                        hint("sidebar.right", "أقسامك تظهر هنا", "بعد الدخول يعرض الشريط أقسام حسابك: طالباً أو أستاذاً أو مشرفاً.")
                        hint("command", "اختصارات", "⌘1…⌘9 للأقسام، ⌘R للتحديث، ⌘F للبحث.")
                    }
                }
                Spacer()
                HStack(spacing: 6) {
                    Image(systemName: engine.failure == nil ? "lock.fill" : "wifi.slash").imageScale(.small)
                    Text(verbatim: MacSite.home.host ?? "").font(.caption.monospaced())
                }
                .opacity(0.7)
            }
            .foregroundStyle(.white)
            .padding(.horizontal, 20).padding(.vertical, 22)
            .frame(maxWidth: .infinity, alignment: .leading)
            .kitReveal()
        }
    }

    private func hint(_ symbol: String, _ title: String, _ text: String) -> some View {
        HStack(alignment: .top, spacing: 11) {
            Image(systemName: symbol).font(.system(size: 13, weight: .semibold))
                .frame(width: 28, height: 28)
                .background(.white.opacity(0.14), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).strokeBorder(.white.opacity(0.18), lineWidth: 0.6))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.subheadline.weight(.semibold))
                Text(text).font(.caption).opacity(0.78).fixedSize(horizontal: false, vertical: true)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Detail: the chosen section (native screen or page), with its states

struct MacDetail: View {
    @ObservedObject var model: ShellModel
    @ObservedObject var engine: MacWebEngine
    var examLocked: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var detailID: String { model.selection ?? model.active ?? "" }
    private var showsLaunch: Bool { !model.pageReady && engine.failure == nil }

    var body: some View {
        ZStack {
            page
            if let failure = engine.failure {
                MacFailureView(error: failure, retry: { engine.reload() }, openInBrowser: { engine.openInBrowser() })
                    .transition(.opacity)
                    .zIndex(2)
            }
            if showsLaunch {
                MacLaunchView(progress: engine.progress)
                    .transition(reduceMotion ? .opacity : .opacity.combined(with: .scale(scale: 1.03)))
                    .zIndex(3)
            }
        }
        .animation(KitMotion.animation(.easeInOut(duration: 0.3), reduce: reduceMotion), value: showsLaunch)
        .animation(KitMotion.animation(.easeInOut(duration: 0.2), reduce: reduceMotion), value: engine.failure)
        .overlay(alignment: .top) {
            if model.findBarShown && (model.webInFront || !model.signedIn) && engine.failure == nil {
                MacFindBar(engine: engine) { model.findBarShown = false }
                    .padding(.top, 10)
                    .transition(reduceMotion ? .opacity : .move(edge: .top).combined(with: .opacity))
            }
        }
        .overlay(alignment: .top) {
            if engine.loading && model.pageReady && engine.failure == nil {
                ProgressView(value: min(1, max(0.05, engine.progress))).progressViewStyle(.linear).tint(KitTheme.accent)
                    .frame(height: 2).accessibilityLabel("جارٍ التحميل")
            }
        }
        .overlay(alignment: .bottom) {
            if let notice = engine.notice {
                MacToast(notice: notice) { engine.notice = nil }
                    .padding(.bottom, 18)
                    .transition(reduceMotion ? .opacity : .move(edge: .bottom).combined(with: .opacity))
                    .task(id: notice.id) {
                        try? await Task.sleep(nanoseconds: 7_000_000_000)
                        if !Task.isCancelled, engine.notice?.id == notice.id { engine.notice = nil }
                    }
            }
        }
        .animation(KitMotion.animation(KitMotion.spring, reduce: reduceMotion), value: engine.notice)
        .animation(KitMotion.animation(KitMotion.quick, reduce: reduceMotion), value: model.findBarShown)
        .onPreferenceChange(MirasWebInFrontKey.self) { front in
            Task { @MainActor in if model.webInFront != front { model.webInFront = front } }
        }
        .task {
            // Never hold the page hostage behind the launch view.
            try? await Task.sleep(nanoseconds: 15_000_000_000)
            if !model.pageReady { model.pageReady = true }
        }
        .navigationTitle(model.signedIn ? model.label(for: detailID) : "مِراس")
        .toolbar { toolbar }
        .toolbar(examLocked ? .hidden : .automatic, for: .windowToolbar)
    }

    @ViewBuilder private var page: some View {
        if model.signedIn {
            MirasContent(model: model, id: detailID, placement: .split, ignoredEdges: [])
        } else {
            // Signed out, activation, payment, the proctored exam: the page as it is, alone.
            WebSlot(placement: .bare)
                .preference(key: MirasWebInFrontKey.self, value: true)
        }
    }

    @ToolbarContentBuilder private var toolbar: some ToolbarContent {
        ToolbarItemGroup(placement: .navigation) {
            if model.webInFront || !model.signedIn {
                Button { engine.back() } label: { Label("السابق", systemImage: "chevron.backward") }
                    .disabled(!engine.canGoBack).help("السابق (⌘[)")
                Button { engine.forward() } label: { Label("التالي", systemImage: "chevron.forward") }
                    .disabled(!engine.canGoForward).help("التالي (⌘])")
            }
        }
        ToolbarItemGroup(placement: .primaryAction) {
            if model.signedIn && model.canSearch {
                Button { model.choose(ShellScript.searchID) } label: { Label("بحث سريع", systemImage: "magnifyingglass") }
                    .help("بحث سريع في مِراس (⌘K)")
            }
            Button { model.refresh() } label: { Label("تحديث", systemImage: "arrow.clockwise") }
                .help("تحديث (⌘R)")
        }
    }
}

// MARK: - States

/// Opening: the brand wash, the app's own icon and a real progress line (the page's load progress).
struct MacLaunchView: View {
    var progress: Double
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var breathe = false

    var body: some View {
        ZStack {
            MacBrandBackdrop().ignoresSafeArea()
            VStack(spacing: 20) {
                Image(nsImage: NSApp.applicationIconImage)
                    .resizable().interpolation(.high).scaledToFit()
                    .frame(width: 104, height: 104)
                    .shadow(color: .black.opacity(0.4), radius: 26, y: 14)
                    .scaleEffect(breathe && !reduceMotion ? 1.025 : 1)
                    .accessibilityHidden(true)
                VStack(spacing: 6) {
                    Text("مِراس").font(.system(size: 34, weight: .bold, design: .rounded))
                    Text("جارٍ فتح مساحة العمل…").font(.callout).opacity(0.8)
                }
                ProgressView(value: min(1, max(0.04, progress)))
                    .progressViewStyle(.linear).tint(.white)
                    .frame(width: 220)
                    .accessibilityLabel("جارٍ التحميل")
            }
            .foregroundStyle(.white)
        }
        .onAppear {
            guard !reduceMotion else { return }
            withAnimation(.easeInOut(duration: 2.4).repeatForever(autoreverses: true)) { breathe = true }
        }
    }
}

/// The page could not be reached. Says what happened in the kit's own words and offers the way out.
struct MacFailureView: View {
    let error: KitError
    var retry: () -> Void
    var openInBrowser: () -> Void

    var body: some View {
        ZStack {
            KitBackdrop().ignoresSafeArea()
            VStack(spacing: 16) {
                ZStack {
                    Circle().fill(KitTheme.warning.opacity(0.12)).frame(width: 96, height: 96)
                    Circle().strokeBorder(KitTheme.warning.opacity(0.3), lineWidth: 0.8).frame(width: 96, height: 96)
                    Image(systemName: error == .offline || error == .timeout ? "wifi.slash" : "exclamationmark.triangle")
                        .font(.system(size: 36, weight: .light)).foregroundStyle(KitTheme.warning)
                }
                .accessibilityHidden(true)
                Text("تعذّر فتح مِراس").font(KitTheme.title()).foregroundStyle(KitTheme.textPrimary)
                Text(error.message + "\nتحقق من الاتصال ثم أعد المحاولة.")
                    .font(.callout).foregroundStyle(KitTheme.textSecondary).multilineTextAlignment(.center)
                HStack(spacing: 10) {
                    Button("أعد المحاولة", action: retry).buttonStyle(.borderedProminent).tint(KitTheme.brand)
                        .keyboardShortcut(.defaultAction)
                    Button("افتح في المتصفح", action: openInBrowser).buttonStyle(.bordered)
                }
                .controlSize(.large)
            }
            .padding(36)
            .frame(maxWidth: 440)
            .kitCard(padding: 0)
            .kitReveal()
        }
    }
}

// MARK: - Find in page (⌘F)

struct MacFindBar: View {
    @ObservedObject var engine: MacWebEngine
    var close: () -> Void
    @State private var text = ""
    @State private var missing = false
    @FocusState private var focused: Bool

    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
            TextField("بحث في الصفحة", text: $text)
                .textFieldStyle(.plain)
                .frame(width: 220)
                .focused($focused)
                .onSubmit { search(backwards: false) }
                .onChange(of: text) { _, _ in missing = false }
            if missing { Text("لا نتائج").font(.caption).foregroundStyle(KitTheme.warning) }
            Divider().frame(height: 16)
            Button { search(backwards: true) } label: { Image(systemName: "chevron.up") }
                .help("السابق").accessibilityLabel("النتيجة السابقة")
            Button { search(backwards: false) } label: { Image(systemName: "chevron.down") }
                .help("التالي").accessibilityLabel("النتيجة التالية")
            Button(action: close) { Image(systemName: "xmark.circle.fill").foregroundStyle(.secondary) }
                .keyboardShortcut(.cancelAction).help("إغلاق").accessibilityLabel("إغلاق البحث")
        }
        .buttonStyle(.borderless)
        .padding(.horizontal, 12).padding(.vertical, 8)
        .background(.regularMaterial, in: Capsule())
        .overlay(Capsule().strokeBorder(KitTheme.separator, lineWidth: 0.6))
        .shadow(color: .black.opacity(0.16), radius: 14, y: 6)
        .onAppear { focused = true }
    }

    private func search(backwards: Bool) {
        let query = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !query.isEmpty else { return }
        Task { missing = !(await engine.find(query, backwards: backwards)) }
    }
}

// MARK: - A quiet notice (a finished download, a refused camera)

struct MacToast: View {
    let notice: MacNotice
    var dismiss: () -> Void

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: notice.tone == .good ? "checkmark.circle.fill" : "exclamationmark.circle.fill")
                .foregroundStyle(notice.tone == .good ? KitTheme.success : KitTheme.warning)
            Text(notice.text).font(.callout).lineLimit(3).fixedSize(horizontal: false, vertical: true)
            if let file = notice.file {
                Button("إظهار في Finder") { NSWorkspace.shared.activateFileViewerSelecting([file]); dismiss() }
                    .buttonStyle(.bordered).controlSize(.small)
            }
            Button(action: dismiss) { Image(systemName: "xmark") }.buttonStyle(.borderless).accessibilityLabel("إغلاق")
        }
        .padding(.horizontal, 14).padding(.vertical, 10)
        .frame(maxWidth: 520)
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(KitTheme.separator, lineWidth: 0.6))
        .shadow(color: .black.opacity(0.18), radius: 18, y: 8)
        .accessibilityElement(children: .contain)
    }
}

// MARK: - A window the page opened (a print sheet, an export), shown as a sheet of this window

struct MacPopupSheet: View {
    let popup: MacPopup
    @ObservedObject var engine: MacWebEngine

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 10) {
                Image(systemName: "macwindow.on.rectangle").foregroundStyle(KitTheme.accent)
                Text("نافذة من مِراس").font(.headline)
                Spacer()
                Button { MacWebEngine.print(popup.webView) } label: { Label("طباعة", systemImage: "printer") }
                Button("إغلاق") { engine.popup = nil }.keyboardShortcut(.cancelAction)
            }
            .padding(.horizontal, 16).padding(.vertical, 10)
            .background(.bar)
            Divider()
            MacPopupWebView(webView: popup.webView)
        }
        .frame(minWidth: 760, idealWidth: 1000, maxWidth: 1400, minHeight: 540, idealHeight: 740, maxHeight: 1100)
    }
}
