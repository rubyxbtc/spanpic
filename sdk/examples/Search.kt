import java.io.IOException
import java.nio.file.Paths
import spanpic.SpanPic

fun main() {
    val trace = SpanPic("Search", "catalog", "Kotlin")
    val answer = trace.span("Request") {
        try {
            trace.span<Unit>("Read index") { throw IOException("simulated timeout") }
        } catch (timeout: IOException) {
            trace.span("Read backup") { Thread.sleep(12) }
        }
        trace.span("Answer \"café\"") {
            trace.usage("sample", 120, 30, null)
            "Found"
        }
    }
    check(answer == "Found")
    trace.save(Paths.get("kotlin.json"))
}
