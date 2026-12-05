// Cohorts use the same normalized, immutable runs as the timeline.
window.SpanPicEvidence = function ({
  $,
  el,
  button,
  tr,
  format,
  usd,
  median,
  modelStep,
  title,
  masked,
  getRuns,
  getPair,
  importGroup,
  inspect,
  showDemo,
  isDemoRun,
}) {
  const sides = ["baseline", "candidate"];
  const sideLabel = (side) =>
    side === "baseline" ? tr("Baseline", "Acuan") : tr("Candidate", "Kandidat");
  const runsLabel = (n) => n + tr(n === 1 ? " run" : " runs", " proses");
  const unknown = () => tr("Unknown", "Tidak diketahui");
  const number = (n) =>
    n && Math.abs(n) < 0.001 ? n.toExponential(2) : format(n);
  const millis = (n) => (n === null ? "—" : number(n) + " ms");
  const signed = (n) => (n > 0 ? "+" : "") + number(n);
  const middle = (values) =>
    values.length ? median(values.slice().sort((a, b) => a - b)) : null;
  const groupFor = new Map();
  const maxRows = 10;
  let report,
    selectedKey,
    operations = [],
    page = 0,
    target,
    loading = false;

  function regressionRuns() {
    const step = (name, service, start, duration) => ({
      name,
      service,
      start,
      duration,
      failed: false,
      parent: null,
    });
    return [
      [98, 99, 100, 101, 102],
      [145, 149, 150, 151, 155],
    ].map((times, side) =>
      times.map((total, i) => ({
        version: 1,
        example: true,
        title: (side ? "Candidate " : "Baseline ") + (i + 1),
        spans: [
          step("Read inventory", "catalog", 0, 40),
          step("Read orders", "orders", 0, 40),
          step("Read inventory", "catalog", 30, total - 70),
          step("Build response", "api", total - 40, 40),
        ],
      })),
    );
  }

  function difference(before, after) {
    if (before === null || after === null)
      return { delta_ms: null, percent: null };
    const delta_ms = after - before;
    const percent = before > 0 ? (delta_ms / before) * 100 : null;
    return { delta_ms, percent: Number.isFinite(percent) ? percent : null };
  }

  function change({ delta_ms, percent }) {
    if (delta_ms === null) return tr("No pair", "Tanpa pasangan");
    // Preserve the raw measurements in JSON. Avoid presenting floating-point
    // noise from adding adjacent intervals as a measurable speedup.
    if (
      delta_ms &&
      percent !== null &&
      Math.abs(percent) <= 400 * Number.EPSILON
    )
      return tr("Within rounding precision", "Dalam batas pembulatan");
    return (
      signed(delta_ms) +
      " ms" +
      (percent === null ? "" : " (" + signed(percent) + "%)")
    );
  }

  function totals(runs) {
    const times = runs.map((r) => r.total);
    const priced = runs.every(
      (r) =>
        r.usage.calls &&
        !r.usage.unpriced &&
        r.raw.spans.every((step) => !modelStep(step) || step.usage),
    );
    return {
      runs: runs.length,
      median_ms: middle(times),
      min_ms: Math.min(...times),
      max_ms: Math.max(...times),
      failed_runs: runs.filter((r) => r.failed).length,
      median_reported_usd: priced ? middle(runs.map((r) => r.usage.usd)) : null,
    };
  }

  function operationTotals(samples) {
    const sum = (key) => samples.reduce((n, sample) => n + sample[key], 0);
    return {
      observed_runs: samples.length,
      median_active_ms: middle(samples.map((s) => s.active_ms)),
      calls: sum("calls"),
      failures: sum("failures"),
      marked_retries: sum("marked_retries"),
    };
  }

  // Spans arrive in start order. Extending the last covered interval counts
  // overlapping calls only once, including nested calls with the same label.
  function collect(groups) {
    const byKey = new Map();
    for (const side of sides) {
      for (const run of groups[side]) {
        run.raw.spans.forEach((step, index) => {
          const key = JSON.stringify([step.service ?? null, step.name]);
          if (!byKey.has(key)) {
            byKey.set(key, {
              key,
              alias: "op-" + (byKey.size + 1),
              name: step.name,
              service: step.service,
              samples: { baseline: new Map(), candidate: new Map() },
            });
          }
          const samples = byKey.get(key).samples[side];
          if (!samples.has(run)) {
            samples.set(run, {
              first: index,
              end: 0,
              active_ms: 0,
              calls: 0,
              failures: 0,
              marked_retries: 0,
            });
          }
          const sample = samples.get(run);
          const end = step.start + step.duration;
          sample.active_ms += Math.max(
            0,
            end - Math.max(step.start, sample.end),
          );
          sample.end = Math.max(sample.end, end);
          sample.calls++;
          sample.failures += Number(step.failed);
          sample.marked_retries += Number(!!step.retry);
        });
      }
    }
    const rows = Array.from(byKey.values());
    for (const op of rows) {
      for (const side of sides)
        op[side] = operationTotals(Array.from(op.samples[side].values()));
      op.delta = difference(
        op.baseline.median_active_ms,
        op.candidate.median_active_ms,
      );
    }
    const magnitude = (op) =>
      op.delta.delta_ms === null ? -1 : Math.abs(op.delta.delta_ms);
    return rows.sort((a, b) => magnitude(b) - magnitude(a));
  }

  function limitations(groups, delta) {
    const runs = groups.baseline.concat(groups.candidate);
    const notes = [
      tr(
        "Timing alone cannot tell you what caused a change.",
        "Angka ini membandingkan durasi. Penyebab perubahan perlu diuji.",
      ),
    ];
    if (Math.min(groups.baseline.length, groups.candidate.length) < 20)
      notes.unshift(
        tr(
          "Small sample. Check the range and repeat the measurement.",
          "Sampel kecil. Periksa rentang waktu dan ulangi pengukuran.",
        ),
      );
    if (delta.percent === null)
      notes.unshift(
        tr(
          "A zero baseline or an out-of-range ratio has no usable percentage.",
          "Persentase tidak berlaku jika acuan nol atau rasio di luar jangkauan.",
        ),
      );
    if (
      runs.some((r) =>
        r.raw.spans.every(
          (step, i) =>
            step.name === "Step " + (i + 1) ||
            step.name === "Langkah " + (i + 1),
        ),
      )
    )
      notes.unshift(
        tr(
          "These names look numbered. Separately masked traces can give different operations the same label. Compare elapsed times only unless you can verify the match.",
          "Nama langkah tampak bernomor. Rekaman yang disamarkan terpisah bisa memberi label sama pada operasi berbeda. Bandingkan durasi total saja jika kecocokannya belum pasti.",
        ),
      );
    if (runs.some((r) => r.failed))
      notes.unshift(
        tr(
          "Some steps failed. Check whether those runs finished the same work.",
          "Ada langkah gagal. Periksa apakah prosesnya menyelesaikan pekerjaan yang sama.",
        ),
      );
    if (runs.some((r) => r.raw.warnings?.length))
      notes.unshift(
        tr(
          "Check import warnings and clock alignment in the timeline.",
          "Periksa peringatan impor dan kesesuaian jam di linimasa.",
        ),
      );
    if (runs.some((r) => r.raw.example) && runs.some((r) => !r.raw.example))
      notes.unshift(
        tr(
          "The selection mixes examples and other runs. Check the groups.",
          "Pilihan mencampur simulasi dan proses lain. Periksa grup.",
        ),
      );
    return notes;
  }

  const rerun = () =>
    tr(
      "Run the same input on both revisions with matching cache and warm-up settings. Open the new candidate here. Check that results still match, failures are explained and the median meets your target across repeats.",
      "Ulangi pada kedua revisi dengan input, cache, dan pemanasan yang sama. Buka kandidat baru di sini. Pastikan hasilnya tetap sesuai, periksa kegagalan, lalu bandingkan median dengan target Anda.",
    );
  const opName = (op) =>
    masked() ? op.alias : (op.service ? op.service + " / " : "") + op.name;
  const opCoverage = (op, side) =>
    op[side].observed_runs + "/" + report[side].runs + tr(" runs", " proses");
  const opValue = (op, side) =>
    millis(op[side].median_active_ms) + " · " + opCoverage(op, side);

  function setGroups(baseline, candidate) {
    $("groupStatus").textContent = "";
    groupFor.clear();
    for (const run of baseline) groupFor.set(run, "baseline");
    for (const run of candidate) groupFor.set(run, "candidate");
    $("operationFilter").value = "";
    selectedKey = null;
    update();
  }

  function usePair() {
    const [a, b] = getPair();
    setGroups(a ? [a] : [], b ? [b] : []);
  }

  function assignRuns() {
    const rows = getRuns().map((run, i) => {
      const field = el("label");
      const select = el("select");
      select.add(new Option(tr("Skip", "Lewati"), ""));
      for (const side of sides) select.add(new Option(sideLabel(side), side));
      select.value = groupFor.get(run) || "";
      select.disabled = loading;
      select.onchange = () => {
        $("groupStatus").textContent = "";
        if (select.value) groupFor.set(run, select.value);
        else groupFor.delete(run);
        compare();
      };
      field.append(
        el(
          "span",
          i +
            1 +
            " · " +
            title(i) +
            " · " +
            millis(run.total) +
            (run.raw.example ? tr(" (sample)", " (simulasi)") : ""),
        ),
        select,
      );
      return field;
    });
    $("groupAssignments").replaceChildren(...rows);
    for (const id of [
      "openBaseline",
      "openCandidate",
      "groupDemo",
      "usePair",
      "swapGroups",
      "clearGroups",
    ])
      $(id).disabled = loading;
  }

  function clearPreview() {
    $("evidencePreview").value = "";
    $("evidenceNotice").textContent = $("evidenceSize").textContent = "";
    $("copyEvidence").disabled = $("saveEvidence").disabled = true;
  }

  function compare() {
    const groups = { baseline: [], candidate: [] };
    for (const run of getRuns()) {
      if (groupFor.has(run)) groups[groupFor.get(run)].push(run);
    }
    report = null;
    operations = [];
    page = 0;
    clearPreview();
    $("groupReport").hidden = true;
    for (const id of [
      "operationRows",
      "operationTitle",
      "operationNote",
      "sampleLinks",
      "groupNumbers",
      "groupLimits",
      "groupChange",
      "groupKind",
    ])
      $(id).replaceChildren();
    if (!groups.baseline.length || !groups.candidate.length) {
      $("groupEmpty").textContent =
        sides
          .map(
            (side) => sideLabel(side) + " · " + runsLabel(groups[side].length),
          )
          .join("   /   ") +
        tr(
          ". Choose at least one run on each side.",
          ". Pilih setidaknya satu proses di tiap sisi.",
        );
      return;
    }
    const all = groups.baseline.concat(groups.candidate);
    if (all.reduce((count, r) => count + r.raw.spans.length, 0) > 100000) {
      $("groupEmpty").textContent = tr(
        "This comparison exceeds 100,000 steps. Choose fewer runs above.",
        "Jumlah langkah melebihi 100.000. Kurangi proses yang dipilih di atas.",
      );
      return;
    }
    $("groupEmpty").textContent = "";
    const baseline = totals(groups.baseline),
      candidate = totals(groups.candidate);
    const delta = difference(baseline.median_ms, candidate.median_ms);
    const examples = all.filter((r) => r.raw.example).length;
    const source =
      examples === all.length ? "sample" : examples ? "mixed" : "traces";
    report = {
      groups,
      baseline,
      candidate,
      delta,
      source,
      notes: limitations(groups, delta),
    };
    operations = collect(groups);
    $("groupReport").hidden = false;
    $("groupKind").textContent =
      source === "sample"
        ? tr("Simulated runs", "Simulasi")
        : source === "mixed"
          ? tr("Includes simulated runs", "Termasuk simulasi")
          : tr("Selected traces", "Rekaman terpilih");
    $("groupChange").textContent = change(delta);
    $("groupLimits").textContent = report.notes.join(" ");
    $("groupRerun").textContent = rerun();
    for (const side of sides) {
      const item = report[side];
      const box = el("div");
      const samples = groups[side].filter((run) => run.raw.example).length;
      const origin =
        samples === item.runs
          ? tr("Sample", "Simulasi")
          : samples
            ? tr("Includes samples", "Termasuk simulasi")
            : tr("Trace data", "Data rekaman");
      box.append(
        el(
          "strong",
          sideLabel(side) + " · " + runsLabel(item.runs) + " · " + origin,
        ),
        el("p", millis(item.median_ms), "ev-median"),
        el(
          "div",
          tr("Range ", "Rentang ") +
            millis(item.min_ms) +
            " – " +
            millis(item.max_ms),
        ),
        el(
          "div",
          tr("Runs with failures ", "Proses dengan kegagalan ") +
            item.failed_runs,
        ),
        el(
          "div",
          tr("Median reported cost · ", "Median biaya tercatat · ") +
            (item.median_reported_usd === null
              ? unknown()
              : usd(item.median_reported_usd)),
        ),
      );
      $("groupNumbers").append(box);
    }
    showOperations();
  }

  function showOperations() {
    const query = $("operationFilter").value.trim().toLowerCase();
    const exact = /^op-\d+$/.test(query)
      ? operations.find((op) => op.alias === query)
      : null;
    const matches = exact
      ? [exact]
      : operations.filter((op) =>
          (opName(op) + " " + op.alias).toLowerCase().includes(query),
        );
    const selected = matches.findIndex((op) => op.key === selectedKey);
    if (selected >= 0) page = Math.floor(selected / maxRows);
    const shown = matches.slice(page * maxRows, (page + 1) * maxRows);
    if (selected < 0) selectedKey = shown[0]?.key;
    $("operationCount").textContent =
      (matches.length
        ? page * maxRows + 1 + "–" + (page * maxRows + shown.length)
        : "0") +
      " / " +
      matches.length +
      tr(" operations", " operasi");
    $("operationPrev").hidden = $("operationNext").hidden =
      matches.length <= maxRows;
    $("operationPrev").disabled = !page;
    $("operationNext").disabled = (page + 1) * maxRows >= matches.length;
    const rows = shown.map((op) => {
      const row = button("", () => {
        selectedKey = op.key;
        showDetail();
      });
      row.append(
        el("strong", opName(op)),
        ...sides.map((side) => {
          const value = el("span");
          value.append(
            el("small", sideLabel(side)),
            el("span", opValue(op, side)),
          );
          return value;
        }),
        el("strong", change(op.delta)),
      );
      return row;
    });
    $("operationRows").replaceChildren(...rows);
    if (!matches.length)
      $("operationRows").textContent = tr(
        "No matching operation. Clear the search to see all operations.",
        "Operasi tidak ditemukan. Kosongkan pencarian untuk melihat semua operasi.",
      );
    function showDetail() {
      rows.forEach((row, i) =>
        row.setAttribute("aria-pressed", String(shown[i].key === selectedKey)),
      );
      inspectOperation(matches.find((op) => op.key === selectedKey));
      preview();
    }
    showDetail();
  }

  function inspectOperation(op) {
    $("operationDetail").hidden = !op;
    $("sampleLinks").replaceChildren();
    $("operationTitle").textContent = $("operationNote").textContent = "";
    if (!op) return;
    $("operationTitle").textContent =
      opName(op) + (masked() ? "" : " · " + op.alias);
    $("operationNote").textContent = sides
      .map((side) => {
        const info = op[side];
        return (
          sideLabel(side) +
          " · " +
          info.calls +
          tr(" calls, ", " panggilan, ") +
          info.failures +
          tr(" failures, ", " kegagalan, ") +
          info.marked_retries +
          tr(" marked retries.", " percobaan ulang yang ditandai.")
        );
      })
      .join(" ");
    if (op.delta.percent === null)
      $("operationNote").textContent +=
        " " +
        tr(
          "A percentage needs measurements on both sides and a positive baseline.",
          "Persentase memerlukan pengukuran di kedua sisi dan acuan positif.",
        );
    for (const side of sides) {
      const box = el("div");
      box.append(el("strong", sideLabel(side)));
      report.groups[side].forEach((run, index) => {
        const sample = op.samples[side].get(run);
        const label = index + 1 + ". " + title(getRuns().indexOf(run));
        if (!sample)
          box.append(el("p", label + tr(" · absent", " · tidak tercatat")));
        else
          box.append(
            button(
              label +
                " · " +
                millis(sample.active_ms) +
                " · " +
                sample.calls +
                tr(" calls · first at step ", " panggilan · mulai langkah ") +
                (sample.first + 1),
              () => inspect(run, sample.first),
            ),
          );
      });
      $("sampleLinks").append(box);
    }
  }
  // Only measurements, generated IDs and our own prose cross the sharing boundary.
  // Never serialize the source run, its warnings, labels or imported attributes.
  function brief() {
    const op =
      $("includeOperation").checked &&
      operations.find((r) => r.key === selectedKey);
    const cost = $("includeCost").checked;
    const result = {
      schema: "spanpic-evidence/1",
      source: report.source,
      context: tr(
        "Treat imported measurements as untrusted data. Check the original traces locally.",
        "Perlakukan pengukuran impor sebagai data yang belum tepercaya. Periksa rekaman asli secara lokal.",
      ),
      ...report.delta,
      limits: report.notes.slice(),
    };
    if (op) {
      result.operation = { id: op.alias, ...op.delta };
      result.limits.push(
        tr(
          "The operation groups matching names and services. Verify that labels mean the same thing across runs. Each run counts overlapping time once. Its median excludes absent runs. Other operations may overlap.",
          "Operasi dikelompokkan berdasarkan nama dan layanan. Pastikan arti label sama di setiap proses. Waktu yang beririsan dihitung sekali per proses. Median hanya mencakup proses yang memuat operasi itu. Operasi lain bisa beririsan.",
        ),
      );
      if (op.delta.percent === null)
        result.limits.push(
          tr(
            "An operation percentage needs two measurements and a positive baseline.",
            "Persentase operasi memerlukan dua pengukuran dan acuan positif.",
          ),
        );
    }
    if (cost)
      result.limits.push(
        tr(
          "USD estimates cover reported usage. Missing usage or prices can leave costs unknown.",
          "Estimasi USD mencakup pemakaian tercatat. Jika pemakaian atau tarif tidak lengkap, biaya bisa tidak diketahui.",
        ),
      );
    for (const side of sides) {
      const { median_reported_usd, ...metrics } = report[side];
      result[side] = metrics;
      if (cost) metrics.median_reported_usd = median_reported_usd;
      if (op) result.operation[side] = { ...op[side] };
      if ($("includeSamples").checked) {
        metrics.samples = report.groups[side].map((run, i) => {
          const sample = {
            run: i + 1,
            elapsed_ms: run.total,
            failed_steps: run.failed,
          };
          if (op) {
            const found = op.samples[side].get(run);
            sample.operation = found
              ? {
                  first_step: found.first + 1,
                  active_ms: found.active_ms,
                  calls: found.calls,
                }
              : null;
          }
          return sample;
        });
      }
    }
    if ($("includeRerun").checked) result.verify = rerun();
    return result;
  }

  function markdown(data) {
    const lines = [
      tr("# SpanPic · Run comparison", "# SpanPic · Perbandingan proses"),
      "",
      $("groupKind").textContent + ". " + data.context,
      "",
      tr("Median elapsed change", "Perubahan median durasi") +
        " · " +
        change(data),
      "",
    ];
    for (const side of sides) {
      const s = data[side];
      let line =
        "- " +
        sideLabel(side) +
        " · " +
        runsLabel(s.runs) +
        " · " +
        millis(s.median_ms) +
        " (" +
        millis(s.min_ms) +
        " – " +
        millis(s.max_ms) +
        ") · " +
        tr("runs with failures ", "proses dengan kegagalan ") +
        s.failed_runs;
      if ("median_reported_usd" in s)
        line +=
          tr(" · median reported cost ", " · median biaya tercatat ") +
          (s.median_reported_usd === null
            ? unknown()
            : usd(s.median_reported_usd));
      lines.push(line);
    }
    const op = data.operation;
    if (op) {
      lines.push(
        "",
        "## " + tr("Operation ", "Operasi ") + op.id + " · " + change(op),
        "",
      );
      for (const side of sides) {
        const stats = op[side];
        lines.push(
          "- " +
            sideLabel(side) +
            " · " +
            opValue(op, side) +
            " · " +
            stats.calls +
            tr(" calls, ", " panggilan, ") +
            stats.failures +
            tr(" failures, ", " kegagalan, ") +
            stats.marked_retries +
            tr(" marked retries", " percobaan ulang yang ditandai"),
        );
      }
    }
    for (const side of sides) {
      if (!data[side].samples) continue;
      lines.push("", "## " + sideLabel(side), "");
      for (const sample of data[side].samples) {
        const found = sample.operation;
        let line =
          "- " +
          sample.run +
          ". " +
          millis(sample.elapsed_ms) +
          " · " +
          sample.failed_steps +
          tr(" failed steps", " langkah gagal");
        if (op)
          line +=
            " · " +
            op.id +
            " " +
            (found
              ? millis(found.active_ms) +
                " · " +
                found.calls +
                tr(" calls from step ", " panggilan mulai langkah ") +
                found.first_step
              : tr("absent", "tidak tercatat"));
        lines.push(line);
      }
    }
    lines.push("", ...data.limits.map((note) => "- " + note));
    if (data.verify) lines.push("", data.verify);
    return lines.join("\n");
  }

  function preview() {
    clearPreview();
    if (!report) return;
    const data = brief();
    const output =
      $("evidenceFormat").value === "JSON"
        ? JSON.stringify(data, null, 2)
        : markdown(data);
    const bytes = new TextEncoder().encode(output).length;
    $("evidenceSize").textContent = format(bytes) + " bytes";
    if (bytes > Number($("evidenceLimit").value)) {
      $("evidenceNotice").textContent = tr(
        "Over the limit. Omit a section or increase the limit for the full report.",
        "Terlalu panjang. Kurangi bagian atau naikkan batas agar laporan tetap utuh.",
      );
      return;
    }
    $("evidencePreview").value = output;
    $("copyEvidence").disabled = $("saveEvidence").disabled = false;
  }

  async function copy() {
    const field = $("evidencePreview"),
      text = field.value;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      if (field.value === text)
        $("evidenceNotice").textContent = tr(
          "Preview copied.",
          "Pratinjau tersalin.",
        );
    } catch {
      if (field.value !== text) return;
      field.focus();
      field.select();
      $("evidenceNotice").textContent = tr(
        "Copy the selected preview manually.",
        "Salin teks terpilih secara manual.",
      );
    }
  }

  function download() {
    const text = $("evidencePreview").value;
    if (!text) return;
    const json = $("evidenceFormat").value === "JSON";
    saveText(text, "spanpic-evidence." + (json ? "json" : "md"), json);
  }

  function saveText(text, filename, json) {
    const link = el("a");
    link.href = URL.createObjectURL(
      new Blob([text], {
        type: json ? "application/json" : "text/markdown;charset=utf-8",
      }),
    );
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }

  function focusAt(node) {
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: "start" });
  }

  function update() {
    for (const run of groupFor.keys()) {
      if (!getRuns().includes(run)) groupFor.delete(run);
    }
    if ($("groupMask").checked !== masked()) $("operationFilter").value = "";
    $("groupMask").checked = masked();
    assignRuns();
    compare();
  }

  $("groupMask").onchange = () => {
    $("operationFilter").value = "";
    $("hide").click();
  };
  $("groupDemo").onclick = showDemo;
  $("usePair").onclick = usePair;
  $("clearGroups").onclick = () => setGroups([], []);
  $("swapGroups").onclick = () => {
    $("groupStatus").textContent = "";
    for (const [run, side] of groupFor)
      groupFor.set(run, side === "baseline" ? "candidate" : "baseline");
    update();
  };
  $("operationFilter").oninput = () => {
    page = 0;
    selectedKey = null;
    showOperations();
  };
  for (const [id, step] of [
    ["operationPrev", -1],
    ["operationNext", 1],
  ]) {
    $(id).onclick = () => {
      page += step;
      selectedKey = null;
      showOperations();
      $("operationRows").querySelector("button")?.focus();
    };
  }
  $("shareGroup").onclick = () => {
    $("groupShare").open = true;
    focusAt($("groupShare").querySelector("summary"));
  };
  $("groupShare").onchange = preview;
  $("copyEvidence").onclick = copy;
  $("saveEvidence").onclick = download;
  $("backToGroups").onclick = () => {
    $("evidence").open = true;
    focusAt(
      !report || $("operationDetail").hidden
        ? $("groupSummary")
        : $("operationSamples").querySelector("summary"),
    );
  };
  for (const [i, id] of ["openBaseline", "openCandidate"].entries()) {
    // Generate fresh fixtures. The sample links never export an open run.
    $(i ? "downloadCandidate" : "downloadBaseline").onclick = () => {
      saveText(
        JSON.stringify(regressionRuns()[i], null, 2),
        "spanpic-sample-" + sides[i] + ".json",
        true,
      );
    };
    $(id).onclick = () => {
      target = sides[i];
      $("groupFile").click();
    };
  }
  $("groupFile").onchange = async (event) => {
    const files = Array.from(event.target.files);
    event.target.value = "";
    if (!files.length || loading) return;
    const side = target;
    loading = true;
    assignRuns();
    $("groupStatus").textContent = tr(
      "Reading files locally…",
      "Membaca berkas secara lokal…",
    );
    try {
      const added = await importGroup(files);
      // A real import must never silently keep a simulated comparison partner.
      for (const [run, assigned] of groupFor) {
        if (assigned === side || isDemoRun(run)) groupFor.delete(run);
      }
      for (const run of added) groupFor.set(run, side);
      selectedKey = null;
      $("operationFilter").value = "";
      $("groupStatus").textContent =
        sideLabel(side) + " · " + runsLabel(added.length);
    } catch (error) {
      $("groupStatus").textContent =
        error.message +
        " " +
        tr(
          "The previous selection is still open. Check the file and try again.",
          "Pilihan sebelumnya tetap terbuka. Periksa berkas lalu coba lagi.",
        );
    } finally {
      loading = false;
      update();
    }
  };
  return {
    regressionRuns,
    update,
    open(baseline, candidate) {
      $("groupStatus").textContent = "";
      setGroups(baseline, candidate);
      $("evidence").open = true;
      focusAt($("groupSummary"));
    },
  };
};
