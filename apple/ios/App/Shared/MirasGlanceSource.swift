import Foundation

extension GlanceSource where Reading == MirasGlance {
    /// The app and its widgets open the same drawer of the shared keychain group.
    static var miras: GlanceSource<MirasGlance> {
        GlanceSource(vault: GlanceVault(service: MirasShared.service, accessGroup: MirasShared.accessGroup),
                     baseURL: URL(string: "https://mirasedu.web.app")!, path: "/api/widget")
    }

    /// `refresh`, and a refused key also drops the app's briefing: otherwise the old reading would come back through it.
    func renew() async -> GlanceAnswer<MirasGlance>? {
        let answer = await refresh()
        if answer == .refused { MirasShared.clear() }
        return answer
    }
}
