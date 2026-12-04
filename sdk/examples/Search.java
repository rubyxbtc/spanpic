import java.io.IOException;
import java.nio.file.Path;
import spanpic.SpanPic;

class Search {
    public static void main(String[] args) throws Exception {
        SpanPic trace = new SpanPic("Search", "catalog");
        String answer = trace.span("Request", () -> {
            try {
                trace.span("Read index", () -> { throw new IOException("simulated timeout"); });
            } catch (IOException timeout) {
                trace.span("Read backup", () -> { Thread.sleep(12); return null; });
            }
            return trace.span("Answer \"café\"", () -> {
                trace.usage("sample", 120, 30, 0.004);
                return "Found";
            });
        });
        if (!answer.equals("Found")) throw new AssertionError();
        trace.save(Path.of("java.json"));
    }
}
