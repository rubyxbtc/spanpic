"use strict";
Lab.register("review", (root, api) => {
  const { tr, escape: esc } = api;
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
  let runs = [example(false), example(true)],
    simulated = true,
    serial = 0,
    warning = "";
  const pending = [0, 0];
  const format = (n, suffix = "") =>
    Number.isFinite(n)
      ? n.toLocaleString(api.lang, { maximumFractionDigits: 2 }) + suffix
      : "—";
  const labels = () => [
    ["median_ms", tr("Median", "Median"), " ms"],
    ["p95_ms", "p95", " ms"],
    ["cpu_ms", tr("Median CPU", "Median CPU"), " ms"],
    ["peak_bytes", tr("Peak memory", "Memori puncak"), " MiB"],
    ["count", tr("Runs", "Pengulangan"), ""],
    ["passed", tr("Tests passed, total", "Total tes lulus"), ""],
    ["failed", tr("Tests failed, total", "Total tes gagal"), ""],
    ["skipped", tr("Skipped, total", "Total dilewati"), ""],
  ];
  function value(r, k) {
    let n = r[k];
    return k === "peak_bytes" && Number.isFinite(n) ? n / 1048576 : n;
  }
  function validate(r) {
    if (
      !r ||
      r.schema !== "spanpic-project/1" ||
      r.kind !== "test" ||
      typeof r.ok !== "boolean" ||
      !Number.isSafeInteger(r.count) ||
      r.count < 1 ||
      !(r.median_ms > 0) ||
      !(r.p95_ms > 0) ||
      labels().some(
        ([k]) => r[k] != null && (!Number.isFinite(r[k]) || r[k] < 0),
      )
    )
      throw Error();
    return r;
  }
  function summary() {
    const [a, b] = runs;
    const diff = ((b.median_ms - a.median_ms) / a.median_ms) * 100;
    const timing =
      tr("Median time", "Median waktu") +
      " " +
      (diff > 0 ? "+" : "") +
      format(diff, "%");
    const notes = [];
    if (!b.ok || b.failed > 0)
      notes.push(
        tr(
          "The second command or one of its tests failed. Inspect the failure before accepting this change.",
          "Perintah atau tes kedua gagal. Periksa penyebabnya sebelum menerima perubahan.",
        ),
      );
    if (!a.ok || a.failed > 0)
      notes.push(
        tr(
          "The baseline also needs a failure review.",
          "Periksa juga kegagalan pada pengukuran awal.",
        ),
      );
    if (b.peak_bytes > a.peak_bytes && Number.isFinite(a.peak_bytes))
      notes.push(
        tr(
          "Peak memory rose. Check whether the extra memory fits your deployment.",
          "Pemakaian memori puncak naik. Periksa batas memori saat deployment.",
        ),
      );
    if (!a.command || a.command !== b.command)
      notes.push(
        tr(
          "The commands differ or their identity is missing. Confirm both runs did the same work.",
          "Perintah berbeda atau identitasnya tidak tersedia. Pastikan beban kerjanya sama.",
        ),
      );
    if (a.count !== b.count)
      notes.push(
        tr(
          "The repeat counts differ. Test totals span all repeats.",
          "Jumlah pengulangan berbeda. Total tes mencakup semua pengulangan.",
        ),
      );
    if (Math.min(a.count, b.count) < 20)
      notes.push(
        tr(
          "With fewer than 20 runs, nearest-rank p95 is the slowest observation.",
          "Jika pengulangan kurang dari 20, p95 metode nearest-rank sama dengan waktu paling lambat.",
        ),
      );
    notes.push(
      tr(
        "Keep inputs, machine and cache state comparable. A successful exit alone cannot prove coverage.",
        "Samakan input, mesin, dan kondisi cache. Kode keluar sukses saja tidak menjamin cakupan tes.",
      ),
    );
    const rows = labels().map(([k, l, u]) => [
      l,
      format(value(a, k), u),
      format(value(b, k), u),
    ]);
    rows.push([
      tr("Command", "Perintah"),
      ...[a, b].map((r) =>
        r.ok ? tr("Passed", "Lulus") : tr("Failed", "Gagal"),
      ),
    ]);
    const heading = simulated
      ? tr("Simulated comparison", "Perbandingan simulasi")
      : tr("Recorded comparison", "Perbandingan rekaman");
    const head = [
      tr("Measure", "Metrik"),
      tr("Before", "Sebelum"),
      tr("After", "Sesudah"),
    ];
    const md = [
      "## " + heading,
      timing,
      "",
      head.join(" | "),
      "--- | --- | ---",
      ...rows.map((r) => r.join(" | ")),
      "",
      ...notes.map((n) => "- " + n),
    ].join("\n");
    return { heading, timing, head, rows, notes, md };
  }
  function render() {
    const $ = (s) => root.querySelector(s);
    const cmd =
      "python -m spanpic test --repeat 5 -o before.json -- python -m unittest\n# " +
      tr(
        "Make your change, then run the same tests.",
        "Ubah kode, lalu jalankan tes yang sama.",
      ) +
      "\npython -m spanpic test --repeat 5 -o after.json -- python -m unittest";
    root.innerHTML =
      '<div class="stack"><div class="card stack"><div class="row"><button id="pairReset">' +
      tr("Try the sample", "Coba simulasi") +
      '</button><button id="pairClear">' +
      tr("Clear both", "Kosongkan kedua sisi") +
      '</button></div><div class="grid">' +
      [tr("Before", "Sebelum"), tr("After", "Sesudah")]
        .map(
          (s, i) =>
            "<label>" +
            s +
            " · " +
            (runs[i]
              ? simulated
                ? tr("sample", "simulasi")
                : tr("loaded", "sudah dibuka")
              : tr("choose a test report", "pilih laporan tes")) +
            '<input type="file" id="pair' +
            i +
            '" accept=".json,application/json"></label>',
        )
        .join("") +
      "</div><details><summary>" +
      tr("How to record these files", "Cara membuat kedua file") +
      "</summary><pre>" +
      esc(cmd) +
      "</pre><p>" +
      tr(
        "Replace unittest with your trusted test command. Timing includes process startup. Open trace files in the separate trace viewer.",
        "Ganti unittest dengan perintah tes yang Anda percaya. Durasi mencakup waktu awal proses. Gunakan penampil trace untuk file linimasa.",
      ) +
      '</p></details><div id="pairNotice" role="status" ' +
      (warning ? "" : "hidden") +
      ' class="error">' +
      esc(warning) +
      '</div></div><div id="pairResult" aria-live="polite"></div></div>';
    $("#pairReset").onclick = () => {
      serial++;
      runs = [example(false), example(true)];
      simulated = true;
      warning = "";
      render();
    };
    $("#pairClear").onclick = () => {
      serial++;
      runs = [null, null];
      simulated = false;
      warning = "";
      render();
    };
    for (let i = 0; i < 2; i++)
      $("#pair" + i).onchange = async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        const rev = serial,
          ticket = ++pending[i];
        try {
          if (f.size > 16 * 1024 * 1024) throw Error();
          const r = validate(JSON.parse(await f.text()));
          if (rev !== serial || ticket !== pending[i]) return;
          if (simulated) runs = [null, null];
          simulated = false;
          runs[i] = r;
          warning = "";
          if (runs.every(Boolean))
            api.record(
              "review",
              tr("Test comparison", "Perbandingan tes"),
              summary().timing,
            );
        } catch {
          if (rev !== serial || ticket !== pending[i]) return;
          if (simulated) runs = [null, null];
          simulated = false;
          runs[i] = null;
          warning = tr(
            "Choose a JSON report from spanpic test, up to 16 MiB.",
            "Pilih laporan JSON dari spanpic test, maksimal 16 MiB.",
          );
        }
        render();
      };
    if (!runs.every(Boolean)) {
      $("#pairResult").textContent = tr(
        "Open both reports to compare them.",
        "Buka kedua laporan untuk membandingkan.",
      );
      return;
    }
    const { heading, timing, head, rows, notes, md } = summary();
    $("#pairResult").innerHTML =
      '<article class="card stack"><div><div class="eyebrow">' +
      heading +
      '</div><strong class="metric">' +
      esc(timing) +
      '</strong></div><div class="table-wrap"><table><thead><tr>' +
      head.map((s) => "<th>" + s + "</th>").join("") +
      "</tr></thead><tbody>" +
      rows
        .map(
          (row) =>
            "<tr>" +
            row.map((s) => "<td>" + esc(s) + "</td>").join("") +
            "</tr>",
        )
        .join("") +
      '</tbody></table></div><div class="notice">' +
      notes.map((n) => "<p>" + esc(n) + "</p>").join("") +
      '</div><div class="row"><button class="primary" id="pairCopy">' +
      tr("Copy for review", "Salin untuk ulasan") +
      '</button><button id="pairSave">' +
      tr("Save Markdown", "Simpan Markdown") +
      '</button><a href="https://github.com/rubyxbtc/spanpic/blob/main/BENCH.md">' +
      tr("Compare Git revisions", "Bandingkan revisi Git") +
      '</a></div><pre class="advanced-only">' +
      esc(md) +
      "</pre></article>";
    $("#pairCopy").onclick = () => api.copy(md);
    $("#pairSave").onclick = () =>
      api.download("comparison.md", md, "text/markdown");
  }
  render();
  return render;
});
