import Foundation

// MARK: - Lenient JSON
//
// Miras's server answers with large, loosely typed objects (a number that is sometimes a string,
// fields that exist only for some roles). The native screens read only what they show and send
// back the whole object when a write needs it, so a row keeps the JSON it arrived as.

enum JSONValue: Codable, Hashable {
    case null
    case bool(Bool)
    case number(Double)
    case string(String)
    case array([JSONValue])
    case object([String: JSONValue])

    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() { self = .null }
        else if let b = try? c.decode(Bool.self) { self = .bool(b) }
        else if let n = try? c.decode(Double.self) { self = .number(n) }
        else if let s = try? c.decode(String.self) { self = .string(s) }
        else if let a = try? c.decode([JSONValue].self) { self = .array(a) }
        else if let o = try? c.decode([String: JSONValue].self) { self = .object(o) }
        else { self = .null }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .null: try c.encodeNil()
        case .bool(let b): try c.encode(b)
        case .number(let n): try c.encode(n)
        case .string(let s): try c.encode(s)
        case .array(let a): try c.encode(a)
        case .object(let o): try c.encode(o)
        }
    }

    var string: String {
        switch self {
        case .string(let s): return s
        case .number(let n): return n == n.rounded() && abs(n) < 1e15 ? String(Int64(n)) : String(n)
        case .bool(let b): return b ? "true" : "false"
        default: return ""
        }
    }
    var double: Double? {
        switch self {
        case .number(let n): return n
        case .string(let s):
            return Double(MirasText.latinDigits(s).trimmingCharacters(in: .whitespaces).replacingOccurrences(of: "٫", with: "."))
        case .bool(let b): return b ? 1 : 0
        default: return nil
        }
    }
    var int: Int? { double.flatMap { $0.isFinite ? Int($0) : nil } }
    var bool: Bool {
        switch self {
        case .bool(let b): return b
        case .number(let n): return n != 0
        case .string(let s): return ["true", "1", "yes"].contains(s.lowercased())
        default: return false
        }
    }
    var array: [JSONValue] { if case .array(let a) = self { return a }; return [] }
    var object: [String: JSONValue] { if case .object(let o) = self { return o }; return [:] }

    /// A plain Foundation value for JSONSerialization.
    var any: Any {
        switch self {
        case .null: return NSNull()
        case .bool(let b): return b
        case .number(let n): return n == n.rounded() && abs(n) < 1e15 ? NSNumber(value: Int64(n)) : NSNumber(value: n)
        case .string(let s): return s
        case .array(let a): return a.map(\.any)
        case .object(let o): return o.mapValues(\.any)
        }
    }
}

/// One row of any list: the object as the server sent it, with lenient readers.
struct MRow: Codable, Hashable, Identifiable {
    var fields: [String: JSONValue]

    init(_ fields: [String: JSONValue] = [:]) { self.fields = fields }
    init(from decoder: Decoder) throws {
        fields = (try? decoder.singleValueContainer().decode([String: JSONValue].self)) ?? [:]
    }
    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        try c.encode(fields)
    }

    subscript(_ key: String) -> JSONValue { fields[key] ?? .null }
    func s(_ key: String) -> String { self[key].string }
    func i(_ key: String) -> Int? { self[key].int }
    func d(_ key: String) -> Double? { self[key].double }
    func b(_ key: String) -> Bool { self[key].bool }
    func list(_ key: String) -> [JSONValue] { self[key].array }
    func strings(_ key: String) -> [String] { self[key].array.map(\.string).filter { !$0.isEmpty } }
    func rows(_ key: String) -> [MRow] { self[key].array.map { MRow($0.object) } }
    func obj(_ key: String) -> MRow { MRow(self[key].object) }
    /// First non-empty string among keys.
    func first(_ keys: String...) -> String {
        for k in keys { let v = s(k); if !v.isEmpty { return v } }
        return ""
    }

    var id: String { first("id", "code", "idNumber") }

    /// This row as a request body (a copy with `changes` applied).
    func body(_ changes: [String: Any] = [:]) -> [String: Any] {
        var out = fields.mapValues(\.any)
        for (k, v) in changes { out[k] = v }
        return out
    }
}

/// `{ "<key>": [ rows ] }` answers. Encodes as `{ "__rows": [...], "revision": n }` for the offline cache.
struct MRows: Codable {
    var rows: [MRow]
    var revision: Double?

    init(rows: [MRow] = [], revision: Double? = nil) { self.rows = rows; self.revision = revision }
    init(from decoder: Decoder) throws {
        let o = (try? decoder.singleValueContainer().decode([String: JSONValue].self)) ?? [:]
        revision = o["revision"]?.double
        if let saved = o["__rows"] { rows = saved.array.map { MRow($0.object) }; return }
        // The first non-empty array of objects among the known keys is the list.
        let preferred = ["sections", "questions", "submissions", "joinCodes", "notifications", "exams", "projects", "exercises", "requests"]
        let key = preferred.first { !(o[$0]?.array.isEmpty ?? true) } ?? preferred.first { o[$0] != nil }
        rows = key.map { o[$0]!.array.map { MRow($0.object) } } ?? []
    }
    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        var o: [String: JSONValue] = ["__rows": .array(rows.map { .object($0.fields) })]
        if let r = revision { o["revision"] = .number(r) }
        try c.encode(o)
    }
}

/// The whole object, for answers that are not a list (state, workspace).
struct MDoc: Codable {
    var root: MRow
    init(_ root: MRow = MRow()) { self.root = root }
    init(from decoder: Decoder) throws { root = try MRow(from: decoder) }
    func encode(to encoder: Encoder) throws { try root.encode(to: encoder) }
}
