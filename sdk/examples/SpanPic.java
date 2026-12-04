package spanpic;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.StringJoiner;
import java.util.concurrent.Callable;

/** One synchronous request on one thread. Close every callback before exporting. */
public final class SpanPic {
    private static final class Step {
        final String name;
        final Integer parent;
        final long start;
        long duration;
        boolean failed = true;
        String model;
        String usage;

        Step(String name, Integer parent, long start) {
            this.name = label(name);
            this.parent = parent;
            this.start = start;
        }
    }

    private final String title, service, language;
    private final List<Step> steps = new ArrayList<>();
    private Integer active;
    private long origin;

    public SpanPic(String title, String service) {
        this(title, service, "Java");
    }

    public SpanPic(String title, String service, String language) {
        this.title = label(title);
        this.service = label(service);
        this.language = label(language);
    }

    private static String label(String value) {
        if (value.isBlank() || value.codePointCount(0, value.length()) > 160
                || !java.nio.charset.StandardCharsets.UTF_8.newEncoder().canEncode(value)) {
            throw new IllegalArgumentException("Use a nonblank Unicode label of at most 160 characters");
        }
        return value;
    }

    public <T> T span(String name, Callable<T> work) throws Exception {
        if (steps.size() == 50_000) throw new IllegalStateException("Trace is full");
        long start = System.nanoTime();
        if (steps.isEmpty()) origin = start;
        Step step = new Step(name, active, start - origin);
        active = steps.size();
        steps.add(step);
        try {
            T value = work.call();
            step.failed = false;
            return value;
        } finally {
            step.duration = System.nanoTime() - start;
            active = step.parent;
        }
    }

    /** Record totals once per model call. Pass null if the price is unknown. */
    public void usage(String model, long input, long output, Double usd) {
        if (active == null) throw new IllegalStateException("Call usage inside a span");
        Step step = steps.get(active);
        if (step.usage != null) throw new IllegalStateException("Use one span per model call");
        if (input < 0 || output < 0 || input > 1_000_000_000_000L || output > 1_000_000_000_000L
                || (usd != null && (!Double.isFinite(usd) || usd < 0 || usd > 1e290))) {
            throw new IllegalArgumentException("Invalid token count or cost");
        }
        step.model = label(model);
        step.usage = "{\"input\":" + input + ",\"output\":" + output
                + ",\"usd\":" + (usd == null ? 0 : usd) + ",\"unpriced\":" + (usd == null ? 1 : 0) + "}";
    }

    private static String quote(String text) {
        StringBuilder out = new StringBuilder("\"");
        for (char c : text.toCharArray()) {
            if (c < 32) out.append(String.format("\\u%04x", (int)c));
            else {
                if (c == '"' || c == '\\') out.append('\\');
                out.append(c);
            }
        }
        return out.append('"').toString();
    }

    public String json() {
        if (active != null || steps.isEmpty()) throw new IllegalStateException("Finish recording first");
        StringJoiner rows = new StringJoiner(",", "[", "]");
        for (Step s : steps) {
            String extra = s.usage == null ? "" : ",\"model\":" + quote(s.model) + ",\"usage\":" + s.usage;
            rows.add("{\"name\":" + quote(s.name) + ",\"service\":" + quote(service)
                    + ",\"parent\":" + s.parent + ",\"start\":" + s.start / 1e6
                    + ",\"duration\":" + s.duration / 1e6 + ",\"failed\":" + s.failed + extra + "}");
        }
        return "{\"version\":1,\"title\":" + quote(title) + ",\"language\":" + quote(language)
                + ",\"spans\":" + rows + "}";
    }

    public void save(Path path) throws IOException {
        Files.writeString(path, json() + "\n");
    }
}
