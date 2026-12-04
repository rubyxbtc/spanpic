use spanpic::Trace;
use std::{io, thread, time::Duration};

fn main() -> io::Result<()> {
    let mut trace = Trace::new("Search", "catalog")?;
    trace.span("Request", |trace| {
        trace.span("Read index", |_| {
            thread::sleep(Duration::from_millis(12));
            Ok(())
        })
    })?;
    trace.save("rust.json")
}
