//! Record a synchronous job as a SpanPic v1 JSON document.

use serde_json::{json, Value};
use std::fs::File;
use std::io::{self, BufWriter, Write};
use std::panic::{catch_unwind, resume_unwind, AssertUnwindSafe};
use std::path::Path;
use std::time::Instant;

pub struct Trace {
    title: String,
    service: String,
    origin: Option<Instant>,
    parent: Option<usize>,
    rows: Vec<Value>,
}

fn label(text: &str) -> io::Result<String> {
    if text.trim().is_empty() || text.chars().count() > 160 {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "Use a label of 1 to 160 characters",
        ));
    }
    Ok(text.to_owned())
}

impl Trace {
    pub fn new(title: &str, service: &str) -> io::Result<Self> {
        Ok(Self {
            title: label(title)?,
            service: label(service)?,
            origin: None,
            parent: None,
            rows: Vec::new(),
        })
    }

    /// Time a synchronous callback. Errors propagate. A panic that unwinds also
    /// marks the step as failed before continuing to unwind.
    pub fn span<T>(
        &mut self,
        name: &str,
        work: impl FnOnce(&mut Self) -> io::Result<T>,
    ) -> io::Result<T> {
        let name = label(name)?;
        let index = self.rows.len();
        if index >= 50000 {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                "Start a new trace after 50,000 steps",
            ));
        }
        let parent = self.parent;
        let start = Instant::now();
        let elapsed = start.duration_since(*self.origin.get_or_insert(start));
        self.rows.push(json!({"name":name,"service":self.service,"parent":parent,"start":elapsed.as_secs_f64()*1000.0}));
        self.parent = Some(index);
        let result = catch_unwind(AssertUnwindSafe(|| work(self)));
        self.parent = parent;
        self.rows[index]["duration"] = json!(start.elapsed().as_secs_f64() * 1000.0);
        self.rows[index]["failed"] = json!(!matches!(result, Ok(Ok(_))));
        match result {
            Ok(value) => value,
            Err(payload) => resume_unwind(payload),
        }
    }

    /// Record a single call on the active step. Supply the total USD price or None.
    pub fn usage(
        &mut self,
        model: &str,
        input: u64,
        output: u64,
        usd: Option<f64>,
    ) -> io::Result<()> {
        let invalid = |message| io::Error::new(io::ErrorKind::InvalidInput, message);
        let index = self
            .parent
            .ok_or_else(|| invalid("Record usage inside a step"))?;
        if self.rows[index].get("usage").is_some() {
            return Err(invalid("Use one step per model call"));
        }
        if input > 1_000_000_000_000
            || output > 1_000_000_000_000
            || !(0.0..=1e290).contains(&usd.unwrap_or(0.0))
        {
            return Err(invalid("Invalid token count or price"));
        }
        self.rows[index]["model"] = json!(label(model)?);
        self.rows[index]["usage"] = json!({
            "input": input, "output": output,
            "usd": usd.unwrap_or(0.0), "unpriced": if usd.is_none() { 1 } else { 0 },
        });
        Ok(())
    }

    pub fn snapshot(&self) -> io::Result<Value> {
        if self.rows.is_empty() || self.parent.is_some() {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                "Finish at least one step and close all spans before exporting",
            ));
        }
        Ok(json!({"version":1,"title":self.title,"language":"Rust","spans":self.rows}))
    }

    /// Write JSON, replacing an existing file at the given path.
    pub fn save(&self, path: impl AsRef<Path>) -> io::Result<()> {
        let data = self.snapshot()?;
        let mut out = BufWriter::new(File::create(path)?);
        serde_json::to_writer(&mut out, &data)?;
        out.write_all(b"\n")?;
        out.flush()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nesting_and_errors() -> io::Result<()> {
        let mut t = Trace::new("Café", "web")?;
        assert!(t.snapshot().is_err());
        let result = t.span("request", |t| {
            assert!(t.snapshot().is_err());
            let error = t.span::<()>("read", |_| Err(io::Error::from(io::ErrorKind::NotFound)));
            assert_eq!(error.unwrap_err().kind(), io::ErrorKind::NotFound);
            t.span("retry", |_| Ok(42))
        })?;
        assert_eq!(result, 42);
        let snapshot = t.snapshot()?;
        let rows = &snapshot["spans"];
        assert!(rows[0]["parent"].is_null());
        assert_eq!(rows[0]["start"], 0.0);
        assert_eq!(rows[0]["failed"], false);
        assert_eq!(rows[1]["failed"], true);
        assert_eq!(rows[2]["parent"], 0);
        assert!(t.span(" ", |_| Ok(())).is_err());
        Ok(())
    }

    #[test]
    fn missing_price_is_not_free() -> io::Result<()> {
        let mut t = Trace::new("Answer", "web")?;
        assert!(t.usage("sample", 2, 1, None).is_err());
        t.span("Model", |t| {
            assert!(t.usage("sample", 2, 1, Some(f64::NAN)).is_err());
            t.usage("sample", 2, 1, None)?;
            assert!(t.usage("sample", 2, 1, Some(0.0)).is_err());
            Ok(())
        })?;
        let row = &t.snapshot()?["spans"][0];
        assert_eq!(row["model"], "sample");
        assert_eq!(row["usage"]["unpriced"], 1);
        Ok(())
    }

    #[test]
    fn panic_restores_parent() -> io::Result<()> {
        let mut t = Trace::new("test", "web")?;
        assert!(catch_unwind(AssertUnwindSafe(
            || t.span::<()>("panic", |_| panic!("sample"))
        ))
        .is_err());
        t.span("next", |_| Ok(()))?;
        let snapshot = t.snapshot()?;
        assert_eq!(snapshot["spans"][0]["failed"], true);
        assert!(snapshot["spans"][1]["parent"].is_null());
        Ok(())
    }
}
