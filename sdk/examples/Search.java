import java.nio.file.Files;
import java.nio.file.Path;

// The labels are constants. If adding dynamic strings, use a JSON encoder.
public class Search {
    public static void main(String[] args) throws Exception {
        long start = System.nanoTime();
        Thread.sleep(4); // Read preferences.
        long lookup = System.nanoTime();
        Thread.sleep(12); // Query the index.
        long end = System.nanoTime();

        String report = """
            {"version":1,"title":"Search","language":"Java","spans":[
              {"name":"Request","service":"catalog","parent":null,"failed":false,"start":0,"duration":%s},
              {"name":"Read index","service":"catalog","parent":0,"failed":false,"start":%s,"duration":%s}
            ]}
            """.formatted((end-start)/1e6, (lookup-start)/1e6, (end-lookup)/1e6);
        Files.writeString(Path.of("java.json"), report);
    }
}
