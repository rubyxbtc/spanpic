import Foundation

enum Lookup: Error { case timeout }

let trace = try SpanPic("Search", service: "catalog")
let answer = try trace.span("Request") {
    do {
        try trace.span("Read index") { throw Lookup.timeout }
    } catch Lookup.timeout {
        try trace.span("Read backup") { Thread.sleep(forTimeInterval: 0.012) }
    }
    return try trace.span("Answer \"café\"") {
        try trace.usage("sample", input: 120, output: 30, usd: 0.004)
        return "Found"
    }
}
precondition(answer == "Found")
try trace.save(URL(fileURLWithPath: "swift.json"))
