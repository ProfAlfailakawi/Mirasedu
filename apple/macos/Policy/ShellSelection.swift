import Foundation

// MARK: - What the Mac sidebar shows as chosen

/// Pure rules (tested by `MacSitePolicyTests`). `special` are rows that open over the page
/// without being one of its destinations: the account sheet and quick search.
enum ShellSelection {
    /// The page moved to another destination on its own (a card, a link, its own navigation):
    /// the sidebar follows it, also away from a special row.
    static func afterPageMoved(selection: String?, active: String?) -> String? { active ?? selection }

    /// Never a row that no longer exists: signed out → nothing; a destination the page withdrew →
    /// the page's active one, else the first.
    static func valid(selection: String?, active: String?, destinations: [String], special: Set<String>) -> String? {
        guard !destinations.isEmpty else { return nil }
        if let s = selection, special.contains(s) || destinations.contains(s) { return s }
        if let a = active, destinations.contains(a) { return a }
        return destinations.first
    }
}
