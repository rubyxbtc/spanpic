"use strict";
Lab.register("review", (root, api) => {
  const { tr, escape: esc } = api;
  const $ = (selector) => root.querySelector(selector);
  const example = (after) => ({
    schema: "spanpic-project/1",
    kind: "test",
    count: 5,
    command: "demo",
    ok: !after,
    median_ms: after ? 310 : 820,
    p95_ms: after ? 487 : 910,
    cpu_ms: after ? 201 : 266,
    peak_bytes: (after ? 185 : 120) * 1048576,
    passed: after ? 230 : 240,
    failed: after ? 10 : 0,
    skipped: 0,
  });
  const side = () => ({ report: null, name: "", state: "empty" });
  const sample = () =>
    [false, true].map((after) => ({
      report: example(after),
      name: "",
      state: "sample",
    }));
  let runs = sample();
  const simulated = () => runs[0].state === "sample";
  const names = () => [tr("Baseline", "Acuan"), tr("Candidate", "Versi baru")];
  const labels = () => [
    ["median_ms", tr("Median", "Median"), " ms"],
    ["p95_ms", "p95", " ms"],
    ["cpu_ms", tr("Median CPU", "Median CPU"), " ms"],
    ["peak_bytes", tr("Peak memory", "Memori puncak"), " MiB"],
    ["count", tr("Runs", "Jumlah uji"), ""],
    ["passed", tr("Passed, total", "Total lulus"), ""],
    ["failed", tr("Failed, total", "Total gagal"), ""],
    ["skipped", tr("Skipped, total", "Total dilewati"), ""],
  ];
  const timing = (n) => Number.isFinite(n) && n >= 0 && n < 1e15;
  const count = (n) => Number.isSafeInteger(n) && n >= 0;
  const totals = ["passed", "failed", "skipped"];
  const validMetrics = (r) =>
    [...totals, "peak_bytes"].every((k) => r[k] == null || count(r[k])) &&
    (r.cpu_ms == null || timing(r.cpu_ms));
  const close = (a, b) =>
    Math.abs(a - b) <= Math.max(Math.abs(a), Math.abs(b)) * 1e-12;

  function median(sorted) {
    const i = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[i] : (sorted[i - 1] + sorted[i]) / 2;
  }

  // Match spanpic test. Older summaries can omit individual samples.
  function samplesAgree(r) {
    const samples = r.samples;
    if (!Array.isArray(samples) || samples.length !== r.count) return false;
    if (
      samples.some(
        (s) =>
          !s ||
          !timing(s.elapsed_ms) ||
          !Number.isSafeInteger(s.exit_code) ||
          !validMetrics(s) ||
          (r.ok && (s.exit_code !== 0 || s.failed > 0)),
      )
    )
      return false;
    const values = (key) => samples.map((s) => s[key]);
    const ascending = (a, b) => a - b;
    const elapsed = values("elapsed_ms").sort(ascending);
    if (
      !close(r.median_ms, median(elapsed)) ||
      !close(r.p95_ms, elapsed[Math.ceil(0.95 * r.count) - 1])
    )
      return false;
    for (const key of ["cpu_ms", "peak_bytes", ...totals]) {
      if (r[key] == null) continue;
      const numbers = values(key);
      if (numbers.some((n) => n == null)) return false;
      if (key === "cpu_ms") {
        if (!close(r[key], median(numbers.sort(ascending)))) return false;
      } else {
        const aggregate =
          key === "peak_bytes"
            ? numbers.reduce((max, n) => Math.max(max, n), 0)
            : numbers.reduce((sum, n) => sum + n, 0);
        if (r[key] !== aggregate) return false;
      }
    }
    return true;
  }
  function validate(r) {
    if (
      !r ||
      r.schema !== "spanpic-project/1" ||
      r.kind !== "test" ||
      typeof r.ok !== "boolean" ||
      !count(r.count) ||
      !r.count ||
      !timing(r.median_ms) ||
      !timing(r.p95_ms) ||
      r.p95_ms < r.median_ms ||
      !validMetrics(r) ||
      (r.ok && r.failed > 0) ||
      (r.command != null && typeof r.command !== "string") ||
      (r.findings != null &&
        (!Array.isArray(r.findings) ||
          r.findings.some(
            (f) => !f || typeof f !== "object" || Array.isArray(f),
          ))) ||
      (r.samples !== undefined && !samplesAgree(r))
    )
      throw Error();
    // Keep only typed measurements and the local command identifier. No
    // paths, nested metadata, findings or imported instructions reach exports.
    return {
      ...Object.fromEntries(labels().map(([k]) => [k, r[k]])),
      ok: r.ok,
      command: r.command?.trim(),
      hasSamples: Array.isArray(r.samples),
    };
  }
  function format(n, suffix = "", signed = false) {
    if (!Number.isFinite(n)) return "—";
    const small = n !== 0 && Math.abs(n) < 0.001;
    return (
      n.toLocaleString(api.lang, {
        ...(small
          ? { maximumSignificantDigits: 3 }
          : { maximumFractionDigits: 3 }),
        signDisplay: signed ? "exceptZero" : "auto",
      }) + suffix
    );
  }
  function value(r, k) {
    const n = r[k];
    return k === "peak_bytes" && n != null ? n / 1048576 : n;
  }
  function summary() {
    const [a, b] = runs.map((run) => run.report);
    const delta = b.median_ms - a.median_ms;
    const percent = a.median_ms === 0 ? null : (delta / a.median_ms) * 100;
    const change =
      tr("Median time", "Median waktu") +
      " " +
      format(delta, " ms", true) +
      (Number.isFinite(percent) ? " (" + format(percent, "%", true) + ")" : "");
    const notes = [];
    if (!b.ok)
      notes.push(
        tr(
          "The candidate failed. Reproduce the failure before interpreting the timing. An early exit can shorten a run.",
          "Versi baru gagal. Ulangi tes dan periksa penyebabnya. Proses yang berhenti lebih awal bisa terlihat lebih cepat.",
        ),
      );
    if (!a.ok)
      notes.push(
        tr(
          "The baseline failed. Record a passing baseline before judging speed.",
          "Tes acuan gagal. Rekam ulang acuan yang lulus sebelum menilai kecepatan.",
        ),
      );
    const mismatch = !a.command || a.command !== b.command;
    if (mismatch)
      notes.push(
        tr(
          "The command identifiers differ or are missing. Check that both sides ran the same workload.",
          "Identitas perintah berbeda atau tidak tersedia. Pastikan kedua sisi menjalankan beban kerja yang sama.",
        ),
      );
    if (a.median_ms === 0)
      notes.push(
        tr(
          "The baseline median is zero, so the percentage change is undefined.",
          "Median acuan nol sehingga persentase perubahan tidak bisa dihitung.",
        ),
      );
    if (a.peak_bytes != null && b.peak_bytes > a.peak_bytes)
      notes.push(
        tr(
          "Peak memory rose. Check the individual runs against your memory limit.",
          "Memori puncak naik. Periksa setiap pengukuran terhadap batas memori Anda.",
        ),
      );
    if (a.count !== b.count)
      notes.push(
        tr(
          "The run counts differ. Test totals include every repetition.",
          "Jumlah pengulangan berbeda. Total tes mencakup semua pengulangan.",
        ),
      );
    if (
      a.passed != null &&
      b.passed != null &&
      b.passed / b.count < a.passed / a.count
    )
      notes.push(
        tr(
          "Fewer tests passed per run on average. Check failures, skips and test discovery.",
          "Rata-rata tes yang lulus per pengulangan turun. Periksa kegagalan, tes yang dilewati, dan daftar tes yang terdeteksi.",
        ),
      );
    if (!simulated() && !(a.hasSamples && b.hasSamples))
      notes.push(
        tr(
          "At least one report contains only a summary. Individual measurements could not be checked on that side.",
          "Setidaknya satu laporan hanya berisi ringkasan. Angka per pengulangan pada sisi tersebut tidak bisa diperiksa.",
        ),
      );
    if (Math.min(a.count, b.count) < 20)
      notes.push(
        tr(
          "Below 20 runs, nearest-rank p95 is the slowest observation. Repeat the test before drawing conclusions.",
          "Untuk kurang dari 20 pengukuran, p95 adalah waktu paling lambat. Ulangi tes sebelum menarik kesimpulan.",
        ),
      );
    if ([a, b].some((r) => totals.some((k) => r[k] == null)))
      notes.push(
        tr(
          "Some test counts are missing. Check the runner output to see which tests ran.",
          "Sebagian jumlah tes tidak tersedia. Periksa keluaran perintah untuk melihat tes yang dijalankan.",
        ),
      );
    notes.push(
      tr(
        "Rerun the same command with matching inputs, machine and cache state. Compare failures and test counts again. Timing alone cannot identify the cause.",
        "Ulangi perintah yang sama dengan input, mesin, dan kondisi cache yang setara. Bandingkan lagi kegagalan dan jumlah tes. Durasi saja belum menjelaskan penyebabnya.",
      ),
    );
    const rows = labels().map(([key, label, unit]) => {
      const before = value(a, key),
        after = value(b, key);
      const delta = before == null || after == null ? null : after - before;
      return [
        label,
        format(before, unit),
        format(after, unit),
        format(delta, unit, true),
      ];
    });
    rows.push([
      tr("Command", "Perintah"),
      ...[a, b].map((r) =>
        r.ok ? tr("Passed", "Lulus") : tr("Failed", "Gagal"),
      ),
      "—",
    ]);
    const heading = simulated()
      ? tr("Simulated comparison", "Perbandingan simulasi")
      : tr("Recorded comparison", "Perbandingan rekaman");
    const caution =
      !a.ok || !b.ok
        ? tr("Check failed tests", "Periksa tes yang gagal")
        : mismatch
          ? tr("Check the commands", "Periksa perintah")
          : "";
    const head = [tr("Measure", "Metrik"), ...names(), tr("Change", "Selisih")];
    const caption = tr(
      "Candidate minus baseline. A dash means unavailable or inapplicable.",
      "Versi baru dikurangi acuan. Tanda pisah berarti data tidak tersedia atau tidak berlaku.",
    );
    const md = [
      "## " + heading,
      "",
      change,
      ...(caution ? [caution] : []),
      "",
      caption,
      "",
      head.join(" | "),
      "--- | ---: | ---: | ---:",
      ...rows.map((row) => row.join(" | ")),
      "",
      ...notes.map((n) => "- " + n),
    ].join("\n");
    return { heading, change, caution, caption, head, rows, notes, md };
  }

  async function load(index, file) {
    if (!file) return;
    if (simulated()) runs = [side(), side()];
    const target = { report: null, name: file.name, state: "loading" };
    runs[index] = target;
    render("pair" + index);
    try {
      if (file.size > 16 * 1024 * 1024) throw Error();
      const report = validate(JSON.parse(await file.text()));
      if (runs[index] !== target) return;
      target.report = report;
      target.state = "ready";
      if (runs.every((run) => run.report)) {
        api.record(
          "review",
          tr("Test comparison", "Perbandingan tes"),
          summary().change,
        );
      }
    } catch {
      if (runs[index] !== target) return;
      target.state = "error";
      target.name = "";
    }
    render();
  }

  function render(focusId) {
    const restore =
      focusId ||
      (root.contains(document.activeElement) && document.activeElement.id);
    const instructions = $("#pairInstructions")?.open;
    const preview = $("#pairPreview")?.open;
    const command =
      "python -m spanpic test --repeat 5 -o before.json -- python -m unittest\n# " +
      tr(
        "Make your change, then run the same tests.",
        "Ubah kode, lalu jalankan tes yang sama.",
      ) +
      "\npython -m spanpic test --repeat 5 -o after.json -- python -m unittest" +
      "\npython -m spanpic verify before.json after.json";
    const errors = runs.flatMap((run, i) =>
      run.state === "error" ? [names()[i]] : [],
    );
    const loading = runs.some((run) => run.state === "loading");
    const state = {
      sample: tr("Simulated report", "Laporan simulasi"),
      empty: tr("No report yet", "Belum ada laporan"),
      error: tr("Choose another report", "Pilih laporan lain"),
      loading: tr("Reading report…", "Membaca laporan…"),
      ready: tr("Loaded", "Sudah dibuka"),
    };
    root.innerHTML = `<div class="stack">
      <div class="card stack">
        <div class="grid pair-files">
          ${runs
            .map(
              (run, i) => `
            <label for="pair${i}">
              ${names()[i]}
              <span class="pick">
                ${tr("Open JSON", "Buka JSON")}
                <input type="file" id="pair${i}" accept=".json,application/json" aria-invalid="${run.state === "error"}">
              </span>
              <bdi>${esc(run.name || state[run.state])}</bdi>
            </label>`,
            )
            .join("")}
        </div>
        <div class="pair-controls">
          <details id="pairInstructions" ${instructions ? "open" : ""}>
            <summary>${tr("How to record these files", "Cara membuat kedua file")}</summary>
            <p>${tr(
              "From your project, run these commands with SpanPic installed. Replace unittest with your own trusted test command. Use fresh output paths each time.",
              "Setelah memasang SpanPic, jalankan perintah ini dari folder proyek. Ganti unittest dengan perintah tes tepercaya dan pakai nama file baru setiap kali.",
            )}</p>
            <pre>${esc(command)}</pre>
            <a href="#setup">${tr("Install SpanPic", "Pasang SpanPic")}</a>
          </details>
          <div class="row">
            <button id="pairReset">${tr("Sample", "Contoh")}</button>
            <button id="pairClear">${tr("Clear", "Kosongkan")}</button>
            <button id="pairSwap" ${loading || !runs.every((run) => run.report) ? "disabled" : ""}>${tr("Swap", "Tukar")}</button>
          </div>
        </div>
        <div id="pairNotice" role="alert" ${errors.length ? "" : "hidden"} class="error">${errors.join(" / ")}. ${tr(
          "Choose a valid JSON report from spanpic test, up to 16 MiB. Check the report type, run count and summary against the original samples.",
          "Pilih laporan JSON dari spanpic test, maksimal 16 MiB. Cocokkan jenis laporan, jumlah pengulangan, dan ringkasan dengan sampel asli.",
        )}</div>
      </div>
      <div id="pairResult"></div>
    </div>`;
    $("#pairReset").onclick = () => {
      runs = sample();
      render();
    };
    $("#pairClear").onclick = () => {
      runs = [side(), side()];
      render();
    };
    $("#pairSwap").onclick = () => {
      runs.reverse();
      render();
    };
    for (let i = 0; i < 2; i++)
      $("#pair" + i).onchange = (event) => load(i, event.target.files[0]);
    if (!runs.every((run) => run.report)) {
      $("#pairResult").innerHTML =
        '<p role="status">' +
        (loading
          ? tr("Reading report…", "Membaca laporan…")
          : tr(
              "Open both reports to compare them.",
              "Buka kedua laporan untuk membandingkan.",
            )) +
        "</p>";
    } else {
      const { heading, change, caution, caption, head, rows, notes, md } =
        summary();
      $("#pairResult").innerHTML = `
        <article class="card stack">
          <div class="pair-heading" role="status">
            <div>
              <p class="eyebrow">${heading}</p>
              <h2>${esc(change)}</h2>
            </div>
            ${caution ? '<span class="caution">' + caution + "</span>" : ""}
          </div>
          <div class="table-wrap" tabindex="0" role="region" aria-label="${heading}">
            <table class="pair-table">
              <caption>${caption}</caption>
              <thead><tr>${head.map((s) => '<th scope="col">' + s + "</th>").join("")}</tr></thead>
              <tbody>${rows
                .map(
                  ([name, ...values]) =>
                    '<tr><th scope="row">' +
                    name +
                    "</th>" +
                    values.map((s) => "<td>" + esc(s) + "</td>").join("") +
                    "</tr>",
                )
                .join("")}</tbody>
            </table>
          </div>
          <ul class="pair-notes">${notes.map((n) => "<li>" + esc(n) + "</li>").join("")}</ul>
          <details id="pairPreview" ${preview ? "open" : ""}>
            <summary>${tr("Preview Markdown", "Pratinjau Markdown")}</summary>
            <p class="muted">${tr(
              "The summary omits file names, commands and raw output. Check whether the measurements themselves are safe to share.",
              "Ringkasan menghilangkan nama file, perintah, dan keluaran mentah. Pastikan angka pengukuran boleh dibagikan.",
            )}</p>
            <pre class="pair-preview" tabindex="0">${esc(md)}</pre>
          </details>
          <div class="row pair-actions">
            <button class="primary" id="pairCopy">${tr("Copy for review", "Salin untuk ulasan")}</button>
            <button id="pairSave">${tr("Save Markdown", "Simpan Markdown")}</button>
            <a href="https://github.com/rubyxbtc/spanpic/blob/main/BENCH.md">${tr("Compare Git revisions", "Bandingkan revisi Git")}</a>
          </div>
        </article>`;
      $("#pairCopy").onclick = () => api.copy(md);
      $("#pairSave").onclick = () =>
        api.download("comparison.md", md, "text/markdown");
    }
    if (restore) $(`#${restore}`)?.focus({ preventScroll: true });
  }
  render();
  return render;
});
