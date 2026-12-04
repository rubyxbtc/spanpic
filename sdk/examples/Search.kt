import java.io.File

// Only measured numbers are interpolated. Use a JSON encoder for dynamic labels.
fun main() {
    val start = System.nanoTime()
    Thread.sleep(4) // Read preferences.
    val lookup = System.nanoTime()
    Thread.sleep(12) // Query the index.
    val end = System.nanoTime()

    val total = (end - start) / 1e6
    val offset = (lookup - start) / 1e6
    val duration = (end - lookup) / 1e6
    val report = """
        {"version":1,"title":"Search","language":"Kotlin","spans":[
          {"name":"Request","service":"catalog","parent":null,"failed":false,"start":0,"duration":$total},
          {"name":"Read index","service":"catalog","parent":0,"failed":false,"start":$offset,"duration":$duration}
        ]}
    """.trimIndent()
    File("kotlin.json").writeText(report + "\n")
}
