import Foundation
import Dispatch

/// Use one instance per synchronous request. Export after all callbacks return.
public final class SpanPic {
    public enum RecordingError: Error {
        case invalidLabel, full, inactive, duplicateUsage, invalidUsage, unfinished
    }

    private let title: String
    private let service: String
    private var rows: [[String: Any]] = []
    private var active: Int?
    private var origin: UInt64 = 0

    public init(_ title: String, service: String) throws {
        self.title = try Self.label(title)
        self.service = try Self.label(service)
    }

    private static func label(_ text: String) throws -> String {
        guard text.unicodeScalars.count <= 160,
              !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        else { throw RecordingError.invalidLabel }
        return text
    }

    public func span<T>(_ name: String, _ work: () throws -> T) throws -> T {
        guard rows.count < 50_000 else { throw RecordingError.full }
        let label = try Self.label(name)
        let index = rows.count
        let parent = active
        let start = DispatchTime.now().uptimeNanoseconds
        if index == 0 { origin = start }
        rows.append([
            "name": label, "service": service, "parent": (parent as Any?) ?? NSNull(),
            "start": Double(start - origin) / 1e6, "failed": true
        ])
        active = index
        defer {
            rows[index]["duration"] = Double(DispatchTime.now().uptimeNanoseconds - start) / 1e6
            active = parent
        }
        let result = try work()
        rows[index]["failed"] = false
        return result
    }

    public func usage(_ model: String, input: Int, output: Int, usd: Double? = nil) throws {
        guard let i = active else { throw RecordingError.inactive }
        guard rows[i]["usage"] == nil else { throw RecordingError.duplicateUsage }
        guard (0...1_000_000_000_000).contains(input),
              (0...1_000_000_000_000).contains(output),
              (0...1e290).contains(usd ?? 0)
        else { throw RecordingError.invalidUsage }
        rows[i]["model"] = try Self.label(model)
        rows[i]["usage"] = [
            "input": input, "output": output, "usd": usd ?? 0, "unpriced": usd == nil ? 1 : 0
        ] as [String: Any]
    }

    public func json() throws -> Data {
        guard active == nil, !rows.isEmpty else { throw RecordingError.unfinished }
        let data: [String: Any] = ["version": 1, "language": "Swift", "title": title, "spans": rows]
        return try JSONSerialization.data(withJSONObject: data)
    }

    public func save(_ url: URL) throws {
        try json().write(to: url, options: .atomic)
    }
}
