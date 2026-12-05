(() => {
  "use strict";
  const $ = (id) => document.getElementById(id),
    tr = window.tr;
  function el(tag, text, cls) {
    const n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  function button(label, handler, cls) {
    const n = el("button", label, cls);
    n.type = "button";
    n.onclick = handler;
    return n;
  }
  function need(ok, en, id) {
    if (!ok) throw Error(tr(en, id));
  }
  const format = (v, digits = 3) =>
    v.toLocaleString(window.lang === "id" ? "id-ID" : "en-US", { maximumFractionDigits: digits });
  const ms = (v) =>
    v >= 1000
      ? format(v / 1000) + " s"
      : (v > 0 && v < 0.001 ? "<" + format(0.001) : format(v)) + " ms";
  const usd = (v) =>
    v > 0 && v < 1e-8
      ? "< $0.00000001"
      : "$" + v.toLocaleString("en-US", { maximumFractionDigits: 8 });
  const bytes = (v) =>
    v >= 1048576
      ? format(v / 1048576, 2) + " MiB"
      : v >= 1024
        ? format(v / 1024, 2) + " KiB"
        : format(v) + " B";
  const median = (sorted) =>
    (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
  const asc = (a, b) => a - b;
  const pageSize = 40,
    maxSteps = 50000,
    maxRuns = 30,
    shelf = "spanpic.saved.v1";
  const fields = ["service", "kind", "model", "source", "cache"],
    measures = ["ttft_ms", "cpu_ms", "memory_bytes"];
  function label(s) {
    need(
      typeof s === "string" && s.trim() && Array.from(s).length <= 160,
      "Use a label of 1 to 160 characters.",
      "Gunakan label sepanjang 1 hingga 160 karakter.",
    );
    return s.trim();
  }
  function amount(n, max = 1e300) {
    need(
      Number.isFinite(n) && n >= 0 && n <= max,
      "Invalid measurement.",
      "Nilai pengukuran tidak valid.",
    );
    return n;
  }
  function count(n) {
    need(
      Number.isSafeInteger(n) && n >= 0,
      "Expected a nonnegative integer.",
      "Masukkan bilangan bulat nonnegatif.",
    );
    return n;
  }
  function list(items) {
    need(Array.isArray(items), "Expected a list.", "Diperlukan daftar.");
    return items;
  }
  function normalize(t) {
    need(
      t?.version === 1 &&
        Array.isArray(t.spans) &&
        t.spans.length > 0 &&
        t.spans.length <= maxSteps,
      "Choose SpanPic v1 or OpenTelemetry JSON with 1 to 50,000 steps per run.",
      "Pilih JSON SpanPic v1 atau OpenTelemetry dengan 1 hingga 50.000 langkah per proses.",
    );
    const result = { version: 1, title: label(t.title), spans: [] };
    if (t.example === true) result.example = true;
    if (t.language !== undefined) result.language = label(t.language);
    if (t.warnings !== undefined) result.warnings = list(t.warnings).slice(0, 20).map(label);
    for (const [i, r] of t.spans.entries()) {
      need(
        r &&
          typeof r.failed === "boolean" &&
          (r.parent === null || (Number.isInteger(r.parent) && r.parent >= 0 && r.parent < i)) &&
          (i ? r.start >= result.spans[i - 1].start : r.start === 0),
        "Check the parent, order and status of step " + (i + 1) + ".",
        "Periksa induk, urutan, dan status langkah " + (i + 1) + ".",
      );
      const row = {
        name: label(r.name),
        parent: r.parent,
        start: amount(r.start, 1e12),
        duration: amount(r.duration, 1e12),
        failed: r.failed,
      };
      for (const k of fields) if (r[k] !== undefined) row[k] = label(r[k]);
      for (const k of measures) if (r[k] !== undefined) row[k] = amount(r[k]);
      if (r.retry !== undefined) {
        need(
          typeof r.retry === "boolean",
          "Invalid retry flag.",
          "Penanda percobaan ulang tidak valid.",
        );
        row.retry = r.retry;
      }
      if (r.usage !== undefined) {
        const u = r.usage;
        row.usage = {
          input: count(u?.input),
          output: count(u.output),
          unpriced: count(u.unpriced),
          usd: amount(u.usd, 1e290),
        };
      }
      result.spans.push(row);
    }
    return result;
  }

  // Read only supported OTLP fields. Keep absolute timestamps as integers until
  // after subtracting the trace origin, even when the payload spans services.
  function parseJSON(text) {
    return JSON.parse(text, (key, value, ctx) => {
      if (
        ["startTimeUnixNano", "endTimeUnixNano"].includes(key) &&
        typeof value === "number" &&
        !Number.isSafeInteger(value)
      ) {
        need(
          ctx?.source,
          "This browser needs OTLP nanoseconds as strings. Try the SpanPic CLI.",
          "Browser ini memerlukan nanodetik OTLP dalam bentuk teks. Gunakan CLI SpanPic.",
        );
        return ctx.source;
      }
      return value;
    });
  }
  function attributes(obj) {
    const out = new Map();
    for (const item of list(obj?.attributes ?? [])) {
      need(typeof item?.key === "string", "Invalid OTLP attribute.", "Atribut OTLP tidak valid.");
      for (const k of ["stringValue", "intValue", "doubleValue", "boolValue"])
        if (item.value?.[k] !== undefined) {
          out.set(item.key, item.value[k]);
          break;
        }
    }
    return Object.fromEntries(out);
  }
  function ident(v, n) {
    need(
      typeof v === "string" && v.length === n && /^[a-f0-9]+$/i.test(v) && !/^0+$/.test(v),
      "Invalid OpenTelemetry ID.",
      "ID OpenTelemetry tidak valid.",
    );
    return v.toLowerCase();
  }
  function uint(v) {
    need(
      (typeof v === "string" && /^[0-9]{1,20}$/.test(v)) || (Number.isSafeInteger(v) && v >= 0),
      "Invalid OTLP integer.",
      "Bilangan bulat OTLP tidak valid.",
    );
    return BigInt(v);
  }
  function timestamp(v) {
    const n = uint(v);
    need(n < 2n ** 64n, "Timestamp out of range.", "Waktu di luar batas.");
    return n;
  }
  function otlpRow(s, service, duration) {
    const a = attributes(s),
      model = a["gen_ai.response.model"] || a["gen_ai.request.model"];
    const input = a["gen_ai.usage.input_tokens"],
      output = a["gen_ai.usage.output_tokens"],
      cost = a["spanpic.usd"];
    let kind =
      typeof s.kind === "string"
        ? s.kind.replace(/^SPAN_KIND_/, "").toLowerCase()
        : ["unspecified", "internal", "server", "client", "producer", "consumer"][s.kind];
    if (model || input !== undefined || output !== undefined) kind = "llm";
    else if (["db.system", "db.system.name", "db.operation.name"].some((k) => k in a)) kind = "db";
    else if ("http.request.method" in a || "http.method" in a) kind = "http";
    const row = {
      name: s.name,
      service,
      kind: kind || "internal",
      duration,
      failed: [2, "2", "STATUS_CODE_ERROR"].includes(s.status?.code),
    };
    if (model) row.model = model;
    if ("gen_ai.response.time_to_first_chunk" in a)
      row.ttft_ms = 1000 * amount(a["gen_ai.response.time_to_first_chunk"]);
    for (const k of [...fields, ...measures, "retry"]) {
      const value = a["spanpic." + k];
      if (value !== undefined)
        row[k] = measures.includes(k) && typeof value === "string" ? Number(uint(value)) : value;
    }
    if (input !== undefined || output !== undefined || cost !== undefined)
      row.usage = {
        input: Number(uint(input ?? 0)),
        output: Number(uint(output ?? 0)),
        usd: typeof cost === "string" ? Number(uint(cost)) : (cost ?? 0),
        unpriced: cost === undefined ? 1 : 0,
      };
    return row;
  }
  const warningText = new Map([
    [
      "Some parents are missing. Their children are shown as roots.",
      "Beberapa induk tidak ada. Langkah anak ditampilkan terpisah.",
    ],
    [
      "A parent started later. Its child is shown separately. Check the service clocks.",
      "Ada induk yang dimulai lebih lambat. Langkah anak ditampilkan terpisah. Periksa jam tiap layanan.",
    ],
    [
      "Cross-service timing assumes synchronized clocks.",
      "Pengukuran lintas layanan mengasumsikan jam tiap layanan sudah sinkron.",
    ],
  ]);
  function joinTrace(group) {
    // Ties in start time need parents first. Walk ancestry iteratively to
    // support deeply nested traces without overflowing the JS call stack.
    const depth = new Map();
    for (const id of group.keys()) {
      let cursor = id;
      const chain = new Set();
      while (group.has(cursor) && !depth.has(cursor)) {
        need(!chain.has(cursor), "Cycle in OTLP parents.", "Induk OTLP membentuk siklus.");
        chain.add(cursor);
        cursor = group.get(cursor).parent;
      }
      let level = depth.get(cursor) ?? -1;
      for (const key of Array.from(chain).reverse()) depth.set(key, ++level);
    }
    const ids = [...group.keys()].sort(
      (a, b) => Number(group.get(a).start - group.get(b).start) || depth.get(a) - depth.get(b),
    );
    const origin = group.get(ids[0]).start,
      index = new Map(),
      warnings = new Set(),
      languages = new Set(),
      services = new Set();
    const spans = ids.map((id, i) => {
      const { row, start, parent, language } = group.get(id);
      if (language) languages.add(language);
      services.add(row.service);
      if (parent && !index.has(parent))
        warnings.add(
          group.has(parent)
            ? "A parent started later. Its child is shown separately. Check the service clocks."
            : "Some parents are missing. Their children are shown as roots.",
        );
      index.set(id, i);
      return { ...row, parent: index.get(parent) ?? null, start: Number(start - origin) / 1e6 };
    });
    if (services.size > 1) warnings.add("Cross-service timing assumes synchronized clocks.");
    return {
      version: 1,
      title: spans[0].name,
      spans,
      warnings: [...warnings],
      ...(languages.size
        ? {
            language: Array.from([...languages].join(" + "))
              .slice(0, 160)
              .join(""),
          }
        : {}),
    };
  }
  function otlp(resources) {
    const groups = new Map();
    for (const res of resources) {
      const a = attributes(res.resource),
        service = label(a["service.name"] ?? "unknown"),
        language =
          a["telemetry.sdk.language"] == null ? undefined : label(a["telemetry.sdk.language"]);
      for (const scope of list(res.scopeSpans ?? res.instrumentationLibrarySpans ?? []))
        for (const s of list(scope.spans ?? [])) {
          const tid = ident(s.traceId, 32),
            sid = ident(s.spanId, 16);
          const parent = [undefined, null, "", "0000000000000000"].includes(s.parentSpanId)
            ? null
            : ident(s.parentSpanId, 16);
          const start = timestamp(s.startTimeUnixNano),
            end = timestamp(s.endTimeUnixNano);
          need(
            end >= start,
            "A span ends before it starts.",
            "Langkah berakhir sebelum waktu mulainya.",
          );
          if (!groups.has(tid)) groups.set(tid, new Map());
          const group = groups.get(tid),
            record = {
              start,
              parent,
              language,
              row: otlpRow(s, service, Number(end - start) / 1e6),
            };
          if (group.has(sid)) {
            const previous = group.get(sid);
            need(
              previous.start === start &&
                previous.parent === parent &&
                previous.language === language &&
                JSON.stringify(previous.row) === JSON.stringify(record.row),
              "Conflicting OTLP span IDs.",
              "Ada ID langkah OTLP yang bertentangan.",
            );
          }
          group.set(sid, record);
          need(group.size <= maxSteps, "Too many steps.", "Terlalu banyak langkah.");
        }
    }
    return [...groups.values()].map(joinTrace);
  }
  function unpack(items) {
    const native = [],
      resources = [];
    // Merge cross-file OTLP batches where the first one was opened. This
    // keeps the before/after order consistent with the command line.
    let insertion = -1;
    for (const data of items) {
      if (data?.resourceSpans !== undefined) {
        if (insertion < 0) insertion = native.length;
        const batch = list(data.resourceSpans);
        need(
          batch.some((resource) =>
            list(resource.scopeSpans ?? resource.instrumentationLibrarySpans ?? []).some(
              (scope) => list(scope.spans ?? []).length,
            ),
          ),
          "An OpenTelemetry batch has no spans.",
          "Satu kumpulan OpenTelemetry tidak berisi langkah.",
        );
        for (const resource of batch) resources.push(resource);
      } else if (data?.traces !== undefined || Array.isArray(data)) {
        const bundle = list(data.traces ?? data);
        need(bundle.length, "A trace bundle is empty.", "Satu kumpulan rekaman kosong.");
        for (const trace of bundle) native.push(trace);
      } else native.push(data);
    }
    if (insertion < 0) return native;
    const imported = otlp(resources);
    need(imported.length, "No OpenTelemetry spans found.", "Tidak ada langkah OpenTelemetry.");
    return native.slice(0, insertion).concat(imported, native.slice(insertion));
  }
  function summarize(raw) {
    const rows = raw.spans,
      depth = [],
      children = rows.map(() => []),
      events = [];
    const usage = { input: 0, output: 0, usd: 0, unpriced: 0, calls: 0 };
    let total = 0,
      failed = 0,
      longest = -1,
      peak = 0,
      overlap = 0;
    rows.forEach((r, i) => {
      depth[i] = r.parent === null ? 0 : depth[r.parent] + 1;
      if (r.parent !== null) children[r.parent].push(i);
      total = Math.max(total, r.start + r.duration);
      failed += Number(r.failed);
      if (r.usage) {
        usage.calls++;
        for (const k of ["input", "output", "usd", "unpriced"]) usage[k] += r.usage[k];
      }
    });
    rows.forEach((r, i) => {
      if (children[i].length) return;
      if (longest < 0 || r.duration > rows[longest].duration) longest = i;
      if (r.duration > 0) events.push([r.start, 1], [r.start + r.duration, -1]);
    });
    events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let concurrent = 0;
    for (const [, delta] of events) {
      concurrent += delta;
      peak = Math.max(peak, concurrent);
    }
    const slow = rows[longest],
      end = slow.start + slow.duration;
    let cursor = slow.start;
    rows.forEach((r, i) => {
      if (i === longest || children[i].length) return;
      const right = Math.min(end, r.start + r.duration);
      overlap += Math.max(0, right - Math.max(cursor, r.start));
      cursor = Math.max(cursor, right);
    });
    return { raw, total, failed, usage, depth, children, longest, peak, overlap };
  }
  function start() {
    const initial = JSON.parse($("data").textContent);
    const live = initial.live === true && /^https?:$/.test(location.protocol);
    let originals = [],
      received = [],
      imports = [],
      regression = [],
      runs = [],
      active = -1,
      base = -1,
      selected = -1,
      page = 0,
      mode = "waterfall",
      zoom = 1,
      offset = 0,
      matches = [],
      indices = [],
      display = null;
    const samples = new Set();
    const masked = () => $("hide").checked;
    const title = (i) => (masked() ? tr("Run ", "Proses ") + (i + 1) : runs[i].raw.title);
    const service = (r) => r.service || tr("Unspecified", "Tidak tercatat");
    const step = (i) => display.spans[i];
    const modelStep = (r) =>
      !!(r.usage || r.model || r.ttft_ms !== undefined || r.kind?.trim().toLowerCase() === "llm");
    function visibleTrace(t) {
      if (!masked()) return t.raw;
      if (!t.mask || t.maskLanguage !== window.lang) {
        t.mask = window.SpanPicExports.redact(t.raw);
        t.maskLanguage = window.lang;
      }
      return t.mask;
    }
    function choose(i, j = -1, reset = true) {
      if (!Number.isInteger(i) || !runs[i]) i = -1;
      $("backToGroups").hidden = true;
      active = i;
      base = Number.isInteger(j) && runs[j] && j !== i ? j : -1;
      selected = runs[i]?.longest ?? -1;
      page = 0;
      if (reset) resetFilters();
      render();
    }
    function defaults() {
      choose(runs.length > 1 ? 1 : runs.length - 1, runs.length > 1 ? 0 : -1);
    }
    function replaceRuns() {
      runs = originals.concat(received, imports, regression);
      for (const r of samples) if (!runs.includes(r)) samples.delete(r);
    }
    function add(items) {
      need(items.length > 0, "No traces found.", "Tidak ada rekaman.");
      need(
        originals.length + imports.length + items.length <= maxRuns,
        "Remove imported runs first. This tab holds 30 non-live runs.",
        "Hapus proses impor terlebih dahulu. Tab ini memuat 30 proses di luar siaran langsung.",
      );
      const parsed = items.map((x) => summarize(normalize(x)));
      imports.push(...parsed);
      replaceRuns();
      choose(runs.indexOf(parsed.at(-1)), parsed.length > 1 ? runs.indexOf(parsed[0]) : -1);
      return parsed;
    }
    function pair(label, value, max, color) {
      const row = el("div", undefined, "sp-pair"),
        bar = el("i");
      bar.style.width = (100 * value) / (max || 1) + "%";
      bar.style.background = color;
      row.append(el("span", label), bar, el("strong", ms(value)));
      return row;
    }
    function useText(u) {
      const pricing =
        usd(u.usd) +
        tr(" priced", " terhitung") +
        (u.unpriced ? " · " + format(u.unpriced) + tr(" unpriced", " tanpa tarif") : "");
      return (
        format(u.input) +
        tr(" in / ", " masuk / ") +
        format(u.output) +
        tr(" out · ", " keluar · ") +
        pricing
      );
    }
    function render() {
      for (const id of ["before", "current"]) {
        const list = $(id);
        list.replaceChildren();
        if (id === "before") list.add(new Option(tr("No comparison", "Tanpa pembanding"), -1));
        runs.forEach((t, i) => {
          const option = new Option(
            (masked() ? "" : i + 1 + ". ") +
              title(i) +
              (t.raw.example ? tr(" (example)", " (contoh)") : ""),
            i,
          );
          option.disabled = id === "before" && i === active;
          list.add(option);
        });
        list.value = id === "current" ? active : base;
        list.disabled = active < 0;
      }
      $("readout").hidden = $("sp-exports").hidden = $("remember").disabled = active < 0;
      $("emptyRuns").hidden = active >= 0;
      historyTable();
      evidence.update();
      if (active < 0) {
        display = null;
        matches = [];
        indices = [];
        for (const id of [
          "title",
          "source",
          "comparison",
          "insight",
          "traceWarnings",
          "serviceFilter",
          "rows",
          "modelTable",
          "resourceInfo",
        ])
          $(id).replaceChildren();
        $("budget").oninput = null;
        select(-1);
        window.SpanPicExports.update(null);
        return;
      }
      const t = runs[active],
        b = runs[base];
      display = visibleTrace(t);
      $("title").textContent = title(active);
      $("source").textContent = [
        t.raw.example
          ? tr("Simulated timings", "Simulasi waktu")
          : tr("Recorded timings", "Hasil pengukuran"),
        display.language,
      ]
        .filter(Boolean)
        .join(" · ");
      const cmp = $("comparison");
      cmp.replaceChildren();
      cmp.hidden = !b;
      if (b) {
        const d = t.total - b.total,
          max = Math.max(t.total, b.total);
        const change =
          d === 0
            ? tr("Same elapsed time", "Durasi sama")
            : ms(Math.abs(d)) +
              (d < 0 ? tr(" shorter", " lebih singkat") : tr(" longer", " lebih lama")) +
              (b.total ? " (" + format((100 * Math.abs(d)) / b.total, 1) + "%)" : "");
        const summary = el("div");
        summary.append(
          el("strong", change),
          el("small", " · " + title(base) + " → " + title(active)),
        );
        cmp.append(
          summary,
          pair(tr("Before", "Awal"), b.total, max, "var(--accent)"),
          pair(tr("Now", "Kini"), t.total, max, "var(--warm)"),
        );
        if (b.usage.calls || t.usage.calls)
          cmp.append(
            el(
              "small",
              tr("Baseline usage · ", "Pemakaian awal · ") +
                (b.usage.calls ? useText(b.usage) : tr("not recorded", "tidak tercatat")),
            ),
          );
      }
      $("metrics").replaceChildren(
        ...[
          [tr("Elapsed", "Durasi"), ms(t.total)],
          [tr("Steps", "Langkah"), format(t.raw.spans.length)],
          [tr("Peak leaf overlap", "Serentak terbanyak"), format(t.peak)],
          [tr("Failed steps", "Langkah gagal"), format(t.failed)],
        ].map(([l, v]) => {
          const n = el("div");
          n.append(el("small", l), el("strong", v));
          return n;
        }),
      );
      const slow = step(t.longest),
        insight = $("insight");
      insight.replaceChildren(
        el("strong", tr("Longest leaf", "Langkah tanpa anak terlama") + " · "),
        button(slow.name, () => reveal(t.longest)),
        " " + ms(slow.duration) + ". ",
      );
      if (t.overlap)
        insight.append(
          ms(t.overlap) +
            tr(
              " overlapped other leaf steps.",
              " berjalan bersamaan dengan langkah tanpa anak lain.",
            ),
        );
      if (t.failed) {
        const first = t.raw.spans.findIndex((r) => r.failed);
        insight.append(
          " " + tr("First recorded failure", "Kegagalan pertama") + " · ",
          button(step(first).name, () => reveal(first)),
        );
      }
      if (t.usage.calls)
        insight.append(
          el(
            "p",
            tr("Model usage · ", "Pemakaian model · ") +
              useText(t.usage) +
              tr(" (estimated USD)", " (estimasi USD)"),
          ),
        );
      const warnings =
        masked() && t.raw.warnings?.length
          ? [
              tr(
                "This trace has warnings. Show names to read them.",
                "Rekaman ini memiliki peringatan. Tampilkan nama untuk membacanya.",
              ),
            ]
          : t.raw.warnings || [];
      $("traceWarnings").replaceChildren(
        ...warnings.map((s) => el("p", tr(s, warningText.get(s) || s))),
      );
      const previous = $("serviceFilter").value;
      $("serviceFilter").replaceChildren(new Option(tr("All services", "Semua layanan"), ""));
      const options = document.createDocumentFragment();
      for (const s of new Set(display.spans.map(service))) options.append(new Option(s, s));
      $("serviceFilter").append(options);
      $("serviceFilter").value = previous;
      if ($("serviceFilter").selectedIndex < 0) $("serviceFilter").value = "";
      modelTable();
      resources();
      filter(false);
    }
    function table(labels, rows) {
      const n = el("table"),
        head = n.createTHead().insertRow(),
        body = n.createTBody();
      labels.forEach((l) => {
        const th = el("th", l);
        th.scope = "col";
        head.append(th);
      });
      rows.forEach((values) => {
        const row = body.insertRow();
        values.forEach((v) => row.insertCell().append(v));
      });
      return n;
    }
    function modelTable() {
      const models = new Map();
      display.spans.forEach((r, i) => {
        if (!modelStep(runs[active].raw.spans[i])) return;
        const key = r.model || tr("No model label", "Tanpa nama model");
        if (!models.has(key))
          models.set(key, {
            n: 0,
            times: [],
            first: [],
            input: 0,
            output: 0,
            usd: 0,
            unpriced: 0,
            missing: 0,
          });
        const m = models.get(key);
        m.n++;
        m.times.push(r.duration);
        if (r.ttft_ms !== undefined) m.first.push(r.ttft_ms);
        if (r.usage) for (const k of ["input", "output", "usd", "unpriced"]) m[k] += r.usage[k];
        else m.missing++;
      });
      $("modelPanel").hidden = !models.size;
      $("modelSummary").textContent =
        tr("Models and cost", "Model dan biaya") + " (" + models.size + ")";
      const rows = Array.from(models, ([name, m]) => [
        name,
        m.n,
        ms(median(m.times.sort(asc))),
        m.first.length ? ms(median(m.first.sort(asc))) : "—",
        m.missing === m.n ? "—" : format(m.input),
        m.missing === m.n ? "—" : format(m.output),
        m.missing === m.n ? "—" : usd(m.usd),
        format(m.unpriced),
        m.missing,
      ]);
      $("modelTable").replaceChildren(
        table(
          [
            tr("Model", "Model"),
            tr("Steps", "Langkah"),
            tr("Median duration", "Median durasi"),
            tr("First response", "Respons awal"),
            tr("Input tokens", "Token masuk"),
            tr("Output tokens", "Token keluar"),
            tr("Priced USD", "USD terhitung"),
            tr("Unpriced calls", "Tanpa tarif"),
            tr("Missing usage", "Tanpa data"),
          ],
          rows,
        ),
      );
      const missing = [...models.values()].some((m) => m.missing);
      $("budget").oninput = () => {
        const input = $("budget"),
          u = runs[active].usage;
        let note = "";
        if (!input.validity.valid)
          note = tr("Enter a nonnegative budget.", "Masukkan anggaran nonnegatif.");
        else if (input.value !== "") {
          const limit = +input.value;
          note =
            u.usd > limit
              ? tr("Over budget by ", "Melebihi anggaran sebesar ") + usd(u.usd - limit) + "."
              : tr("Priced total · ", "Total terhitung · ") + usd(u.usd) + " / " + usd(limit) + ".";
          if (u.unpriced || missing)
            note +=
              " " +
              tr(
                "Partial total. Some costs are unknown.",
                "Total sementara. Sebagian biaya belum diketahui.",
              );
        }
        $("budgetNote").textContent = note;
      };
      $("budget").oninput();
    }
    function resources() {
      const rows = [];
      for (const [key, title, fmt] of [
        ["cpu_ms", "CPU", ms],
        ["memory_bytes", tr("Memory", "Memori"), bytes],
      ]) {
        let max = -1;
        display.spans.forEach((r, i) => {
          if (r[key] !== undefined && (max < 0 || r[key] > step(max)[key])) max = i;
        });
        if (max >= 0) {
          const p = el("p", title + " · " + fmt(step(max)[key]) + " · ");
          p.append(button(step(max).name, () => reveal(max)));
          rows.push(p);
        }
      }
      $("resources").hidden = !rows.length;
      $("resourceInfo").replaceChildren(
        el(
          "p",
          tr(
            "Largest reported value per metric. Nested or overlapping measurements can cover the same work, so values are not added together.",
            "Nilai terbesar yang tercatat untuk tiap metrik. Pengukuran yang bertumpuk bisa mencakup pekerjaan yang sama sehingga nilainya tidak dijumlahkan.",
          ),
        ),
        ...rows,
      );
    }
    function bounds() {
      const total = runs[active].total,
        width = total / zoom,
        left = offset * (total - width);
      return { left, right: left + width, width };
    }
    function resetFilters() {
      for (const id of ["searchSteps", "minTime", "stateFilter", "serviceFilter"]) $(id).value = "";
      zoom = 1;
      offset = 0;
      page = 0;
    }
    function filter(reset = true) {
      if (active < 0) return;
      if (reset) page = 0;
      const { left, right } = bounds(),
        query = $("searchSteps").value.trim().toLowerCase(),
        svc = $("serviceFilter").value,
        state = $("stateFilter").value,
        min = Math.max(0, +$("minTime").value);
      const t = runs[active];
      matches = [];
      display.spans.forEach((r, i) => {
        if (zoom !== 1 && (r.start > right || r.start + r.duration < left)) return;
        if ((svc && service(r) !== svc) || r.duration < min) return;
        if (
          (state === "failed" && !r.failed) ||
          (state === "retry" && !r.retry) ||
          (state === "leaf" && t.children[i].length) ||
          (state === "model" && !modelStep(t.raw.spans[i])) ||
          (state === "cache" && !t.raw.spans[i].cache)
        )
          return;
        if (
          query &&
          ![r.name, r.service, r.kind, r.model, r.source, r.cache].some((x) =>
            x?.toLowerCase().includes(query),
          )
        )
          return;
        matches.push(i);
      });
      if (!reset && matches.includes(selected))
        page = Math.floor(matches.indexOf(selected) / pageSize);
      draw();
    }
    function reveal(i) {
      resetFilters();
      selected = i;
      filter(false);
      $("detail").scrollIntoView({ block: "nearest" });
    }
    const colors = {
      parent: "var(--parent)",
      leaf: "var(--accent)",
      longest: "var(--purple)",
      failed: "var(--fail)",
    };
    function kind(i) {
      const t = runs[active];
      return step(i).failed
        ? "failed"
        : t.children[i].length
          ? "parent"
          : i === t.longest
            ? "longest"
            : "leaf";
    }
    function kindText(i) {
      return {
        parent: tr("Parent", "Induk"),
        leaf: tr("Leaf", "Tanpa anak"),
        longest: tr("Longest leaf", "Terpanjang tanpa anak"),
        failed: tr("Failed", "Gagal"),
      }[kind(i)];
    }
    function place(n, i) {
      const { left, width } = bounds(),
        r = step(i),
        start = Math.max(0, (r.start - left) / (width || 1)),
        end = Math.min(1, (r.start + r.duration - left) / (width || 1));
      n.style.left = "min(calc(100% - 3px)," + 100 * start + "%)";
      n.style.width = Math.max(0, 100 * (end - start)) + "%";
    }
    function stepButton(i, cls) {
      const r = step(i),
        n = button("", () => select(i), cls);
      n.dataset.steps = String(i);
      n.title = [
        r.name,
        service(r),
        kindText(i),
        ms(r.start) + " → " + ms(r.start + r.duration),
        ms(r.duration),
      ].join(" · ");
      n.setAttribute("aria-description", n.title);
      return n;
    }
    function waterfall() {
      for (const i of indices) {
        const r = step(i),
          n = stepButton(i, "sp-step"),
          name = el("span", (r.failed ? "× " : "") + r.name, "sp-name"),
          track = el("span", undefined, "sp-track"),
          bar = el("span", undefined, "sp-barfill");
        name.style.paddingLeft = Math.min(runs[active].depth[i], 5) * 10 + "px";
        place(bar, i);
        bar.style.background = colors[kind(i)];
        track.append(bar);
        n.append(name, track, el("span", ms(r.duration), "sp-num"));
        $("rows").append(n);
      }
    }
    function flame() {
      const groups = new Map();
      for (const i of indices) {
        const depth = runs[active].depth[i];
        if (!groups.has(depth)) groups.set(depth, []);
        groups.get(depth).push(i);
      }
      for (const depth of [...groups.keys()].sort(asc)) {
        $("rows").append(el("div", tr("Depth ", "Kedalaman ") + depth, "sp-depth"));
        const lanes = [];
        for (const i of groups.get(depth)) {
          const r = step(i);
          // A wall-time flame chart needs more than one lane at a depth when
          // siblings run concurrently or are too narrow to draw side by side.
          const { left, width } = bounds(),
            x = Math.max(left, r.start),
            minWidth = (width || 1) * 0.022;
          let lane = lanes.find((l) => l.until <= x);
          if (!lane) {
            lane = { node: el("div", undefined, "sp-lane") };
            lanes.push(lane);
            $("rows").append(lane.node);
          }
          lane.until = Math.max(x + minWidth, r.start + r.duration);
          const n = stepButton(i, "sp-flame");
          n.textContent = (r.failed ? "× " : "") + r.name + " · " + ms(r.duration);
          n.style.setProperty("--bar", colors[kind(i)]);
          place(n, i);
          lane.node.append(n);
        }
      }
    }
    function services() {
      const groups = new Map();
      for (const i of indices) {
        const r = step(i),
          parent = r.parent === null ? null : service(step(r.parent)),
          child = service(r),
          key = JSON.stringify([parent, child]);
        if (!groups.has(key)) groups.set(key, { parent, child, steps: [] });
        groups.get(key).steps.push(i);
      }
      $("rows").append(
        el(
          "p",
          tr(
            "Parent service → child service on this page. Select an edge to inspect its longest step.",
            "Layanan induk → layanan anak pada halaman ini. Pilih hubungan untuk melihat langkah terlamanya.",
          ),
          "sp-muted",
        ),
      );
      for (const { parent, child, steps } of groups.values()) {
        const longest = steps.reduce((a, b) => (step(a).duration >= step(b).duration ? a : b)),
          fails = steps.filter((i) => step(i).failed).length;
        const n = button("", () => select(longest), "sp-edge");
        n.dataset.steps = steps.join(",");
        n.append(
          el("span", parent ?? tr("Root", "Awal"), "sp-node"),
          el("span", "→"),
          el("span", child, "sp-node"),
          el(
            "small",
            [
              steps.length + tr(steps.length === 1 ? " step" : " steps", " langkah"),
              ms(step(longest).duration) + tr(" longest", " terlama"),
              fails + tr(" failed", " gagal"),
            ].join(" · "),
          ),
        );
        $("rows").append(n);
      }
    }
    function draw() {
      const maxPage = Math.max(0, Math.ceil(matches.length / pageSize) - 1);
      page = Math.min(maxPage, Math.max(0, page));
      const first = page * pageSize;
      indices = matches.slice(first, first + pageSize);
      const { left, right, width } = bounds();
      $("ticks").replaceChildren(
        ...[0, 0.25, 0.5, 0.75, 1].map((f) => el("span", ms(left + width * f))),
      );
      $("windowLabel").textContent = ms(left) + " – " + ms(right);
      $("panLabel").hidden = zoom === 1;
      $("pan").value = offset * 10000;
      $("zoomLevel").textContent = zoom + "×";
      $("zoomIn").disabled = zoom >= 1024 || !width;
      $("zoomOut").disabled = $("fit").disabled = zoom === 1;
      for (const n of $("views").children)
        n.setAttribute("aria-pressed", String(n.dataset.mode === mode));
      const axis = $("ticks").parentElement;
      axis.hidden = mode === "services" || !indices.length;
      axis.classList.toggle("sp-allaxis", mode === "flame");
      $("rows").replaceChildren();
      $("legend").replaceChildren();
      if (!indices.length)
        $("rows").append(
          el(
            "p",
            tr(
              "No steps match. Reset the view or change the filters.",
              "Tidak ada langkah yang cocok. Atur ulang tampilan atau ubah filter.",
            ),
          ),
        );
      else {
        ({ waterfall, flame, services })[mode]();
        if (mode !== "services")
          for (const key of new Set(indices.map(kind))) {
            const n = el("span"),
              dot = el("i");
            dot.style.background = colors[key];
            n.append(dot, kindText(indices.find((i) => kind(i) === key)));
            $("legend").append(n);
          }
      }
      $("page").textContent =
        (indices.length ? first + 1 + "–" + (first + indices.length) : "0") +
        tr(" of ", " dari ") +
        matches.length;
      $("prev").disabled = page === 0;
      $("next").disabled = page === maxPage;
      $("prev").hidden = $("next").hidden = $("jumpLabel").hidden = maxPage === 0;
      $("jumpPage").max = maxPage + 1;
      $("jumpPage").value = page + 1;
      select(indices.includes(selected) ? selected : (indices[0] ?? -1));
      window.SpanPicExports.update({
        current: runs[active].raw,
        baseline: runs[base]?.raw ?? null,
        indices: [...indices],
        hide: masked(),
        page,
      });
    }
    function select(i) {
      selected = i;
      $("detail").hidden = i < 0;
      for (const n of $("rows").querySelectorAll("[data-steps]"))
        n.setAttribute("aria-pressed", String(n.dataset.steps.split(",").includes(String(i))));
      $("selected").textContent = $("info").textContent = $("usage").textContent = "";
      $("relatives").replaceChildren();
      if (i < 0) return;
      const r = step(i),
        t = runs[active];
      $("selected").textContent = r.name;
      const info = [
        kindText(i),
        ms(r.start) + " → " + ms(r.start + r.duration),
        ms(r.duration),
        format((100 * r.duration) / (t.total || 1), 1) + tr("% of elapsed time", "% dari durasi"),
        r.service,
        r.kind,
        r.model,
        r.source,
      ];
      if (r.cache) info.push("Cache " + r.cache);
      if (r.retry) info.push(tr("Retry", "Percobaan ulang"));
      if (r.ttft_ms !== undefined)
        info.push(tr("First response ", "Respons awal ") + ms(r.ttft_ms));
      if (r.cpu_ms !== undefined) info.push("CPU " + ms(r.cpu_ms));
      if (r.memory_bytes !== undefined) info.push(tr("Memory ", "Memori ") + bytes(r.memory_bytes));
      $("info").textContent = info.filter(Boolean).join(" · ");
      $("usage").textContent = r.usage ? useText(r.usage) : "";
      if (r.parent !== null)
        $("relatives").append(
          button(tr("Parent · ", "Induk · ") + step(r.parent).name, () => reveal(r.parent)),
        );
      if (t.children[i].length)
        $("relatives").append(
          button(tr("First child", "Anak pertama") + " (" + t.children[i].length + ")", () =>
            reveal(t.children[i][0]),
          ),
        );
      if (mode === "services") {
        const n = $("rows").querySelector('[aria-pressed="true"]');
        if (n && n.dataset.steps.includes(",")) {
          const selectStep = el("select");
          selectStep.setAttribute(
            "aria-label",
            tr("Step on this edge", "Langkah pada hubungan ini"),
          );
          for (const id of n.dataset.steps.split(","))
            selectStep.add(new Option(step(+id).name + " · " + ms(step(+id).duration), id));
          selectStep.value = i;
          selectStep.onchange = () => select(+selectStep.value);
          $("relatives").append(selectStep);
        }
      }
    }
    function setZoom(next) {
      const { left, width } = bounds(),
        total = runs[active].total,
        s = selected < 0 ? null : step(selected);
      const center =
        s && next > zoom
          ? Math.min(left + width, Math.max(left, s.start + s.duration / 2))
          : left + width / 2;
      zoom = next;
      offset =
        zoom === 1 || !total
          ? 0
          : Math.min(1, Math.max(0, (center - total / (2 * zoom)) / (total - total / zoom)));
      filter();
    }
    $("zoomIn").onclick = () => setZoom(zoom * 2);
    $("zoomOut").onclick = () => setZoom(zoom / 2);
    $("fit").onclick = () => setZoom(1);
    $("pan").oninput = (e) => {
      offset = +e.target.value / 10000;
      filter();
    };
    for (const id of ["searchSteps", "minTime", "serviceFilter", "stateFilter"])
      $(id).oninput = () => filter();
    $("resetFilters").onclick = () => {
      resetFilters();
      filter();
    };
    for (const n of $("views").children)
      n.onclick = () => {
        mode = n.dataset.mode;
        draw();
      };
    $("prev").onclick = () => {
      page--;
      draw();
    };
    $("next").onclick = () => {
      page++;
      draw();
    };
    $("jumpPage").onchange = (e) => {
      page = Math.trunc(+e.target.value) - 1;
      draw();
    };
    $("before").onchange = (e) => {
      base = +e.target.value;
      render();
    };
    $("current").onchange = (e) => {
      const i = +e.target.value;
      choose(i, initial.demo && i < originals.length ? (i === 1 ? 0 : i === 6 ? 5 : -1) : base);
    };
    $("hide").onchange = () => {
      $("searchSteps").value =
        $("serviceFilter").value =
        $("importNotice").textContent =
        $("storageNote").textContent =
          "";
      render();
    };
    function sampleStats() {
      const sorted = [...samples].map((t) => t.total).sort(asc),
        n = sorted.length;
      $("sampleStats").textContent = n
        ? [
            "n = " + n,
            tr("Median ", "Median ") + ms(median(sorted)),
            "p95 " + ms(sorted[Math.ceil(0.95 * n) - 1]),
            tr("Range ", "Rentang ") + ms(sorted[0]) + " – " + ms(sorted[n - 1]),
          ].join(" · ")
        : tr("No samples selected.", "Belum ada sampel yang dipilih.");
    }
    function historyTable() {
      $("historyLabel").textContent =
        tr("Run history and percentiles", "Riwayat dan persentil") + " (" + runs.length + ")";
      const rows = runs.map((t, i) => {
        const check = el("input");
        check.type = "checkbox";
        check.checked = samples.has(t);
        check.setAttribute("aria-label", tr("Include ", "Sertakan ") + title(i));
        check.onchange = () => {
          check.checked ? samples.add(t) : samples.delete(t);
          sampleStats();
        };
        const actions = el("div"),
          compare = button(tr("Set baseline", "Jadikan acuan"), () => {
            choose(active, i);
            $("report").scrollIntoView();
          });
        compare.disabled = i === active;
        actions.append(
          button(tr("View", "Lihat"), () => {
            choose(i);
            $("report").scrollIntoView();
          }),
          compare,
        );
        return [
          check,
          title(i) + (t.raw.example ? tr(" (example)", " (contoh)") : ""),
          ms(t.total),
          format(t.raw.spans.length),
          actions,
        ];
      });
      $("history").replaceChildren(
        table(
          [
            tr("Sample", "Sampel"),
            tr("Run", "Proses"),
            tr("Elapsed", "Durasi"),
            tr("Steps", "Langkah"),
            tr("Actions", "Tindakan"),
          ],
          rows,
        ),
      );
      $("clear").disabled = !imports.length && !regression.length;
      sampleStats();
    }
    $("selectSamples").onclick = () => {
      runs.forEach((t) => samples.add(t));
      historyTable();
    };
    $("clearSamples").onclick = () => {
      samples.clear();
      historyTable();
    };
    $("clear").onclick = () => {
      if (
        confirm(
          tr(
            "Remove imported and custom runs from this tab?",
            "Hapus proses impor dan buatan sendiri dari tab ini?",
          ),
        )
      ) {
        imports = [];
        regression = [];
        replaceRuns();
        defaults();
      }
    };
    function saved() {
      return list(JSON.parse(localStorage.getItem(shelf) || "[]"));
    }
    $("remember").onclick = () => {
      try {
        const items = saved();
        need(
          items.length < 20,
          "Delete saved copies first. Limit 20.",
          "Hapus salinan tersimpan dulu. Batasnya 20.",
        );
        items.push(visibleTrace(runs[active]));
        localStorage.setItem(shelf, JSON.stringify(items));
        $("storageNote").textContent = tr("Saved in this browser.", "Tersimpan di browser ini.");
      } catch {
        $("storageNote").textContent = tr(
          "Could not save here. Check the 20-run limit and browser storage, or download JSON.",
          "Tidak bisa menyimpan. Periksa batas 20 proses dan ruang browser atau unduh JSON.",
        );
      }
    };
    $("restore").onclick = () => {
      try {
        add(saved());
        $("storageNote").textContent = tr("Loaded saved runs.", "Proses tersimpan dimuat.");
      } catch (e) {
        $("storageNote").textContent = errorMessage(e);
      }
    };
    $("forget").onclick = () => {
      if (
        confirm(
          tr("Delete all copies saved in this browser?", "Hapus semua salinan di browser ini?"),
        )
      )
        try {
          localStorage.removeItem(shelf);
          $("storageNote").textContent = tr(
            "Deleted saved copies. Open runs remain here.",
            "Salinan dihapus. Proses yang terbuka masih ada di sini.",
          );
        } catch {
          $("storageNote").textContent = tr(
            "Browser storage is unavailable.",
            "Penyimpanan browser tidak tersedia.",
          );
        }
    };
    function errorMessage(e) {
      return e instanceof SyntaxError
        ? tr("Could not read JSON.", "JSON tidak bisa dibaca.")
        : e instanceof TypeError || e instanceof RangeError || e instanceof DOMException
          ? tr(
              "Check the trace fields and JSON structure.",
              "Periksa kolom rekaman dan struktur JSON.",
            )
          : e.message;
    }
    async function importGroup(files) {
      const items = [];
      let bytesRead = 0;
      try {
        for (const file of files) {
          bytesRead += file.size;
          need(
            bytesRead <= 64000000,
            "Open up to 64 MB at a time.",
            "Buka maksimal 64 MB sekaligus.",
          );
          let text;
          try {
            text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
          } catch {
            throw Error(tr("Choose readable UTF-8 files.", "Pilih berkas UTF-8 yang bisa dibaca."));
          }
          need(text.trim(), "A file is empty.", "Satu berkas kosong.");
          try {
            items.push(parseJSON(text));
          } catch (e) {
            if (!(e instanceof SyntaxError)) throw e;
            for (const line of text.split(/\r?\n/)) if (line.trim()) items.push(parseJSON(line));
          }
        }
        return add(unpack(items));
      } catch (e) {
        // Browser parser errors may contain excerpts of private input.
        throw Error(errorMessage(e));
      }
    }
    async function loadFiles(files) {
      if (!files.length) return;
      try {
        await importGroup(files);
        $("importNotice").textContent = tr(
          "Loaded locally. Check the selected runs before comparing.",
          "Dimuat secara lokal. Periksa urutan proses sebelum membandingkan.",
        );
      } catch (e) {
        $("importNotice").textContent = errorMessage(e);
      }
      $("report").scrollIntoView();
    }
    $("open").onclick = () => $("file").click();
    $("file").onchange = (e) => {
      const files = [...e.target.files];
      e.target.value = "";
      loadFiles(files);
    };
    const zone = $("sp-drop");
    zone.ondragover = (e) => {
      if (e.dataTransfer.types.includes("Files")) {
        e.preventDefault();
        zone.classList.add("sp-over");
      }
    };
    zone.ondragleave = () => zone.classList.remove("sp-over");
    zone.ondrop = (e) => {
      e.preventDefault();
      zone.classList.remove("sp-over");
      loadFiles(e.dataTransfer.files);
    };
    function editRow(name = "", start = 0, duration = 100) {
      const row = el("div", undefined, "sp-editor-row");
      for (const [k, v] of [name, start, duration].entries()) {
        const l = el("label", undefined, "sp-field"),
          input = el("input");
        l.append(el("span"), input);
        input.required = true;
        if (k === 0) input.maxLength = 160;
        else {
          input.type = "number";
          input.min = 0;
          input.max = 1e12;
          input.step = "any";
        }
        input.value = v;
        row.append(l);
      }
      row.append(button("", () => row.remove()));
      $("editor").append(row);
      translateEditor();
    }
    function translateEditor() {
      for (const row of $("editor").children) {
        row.querySelectorAll("label span").forEach((n, i) => {
          n.textContent = [
            tr("Label", "Nama"),
            tr("Start (ms)", "Mulai (ms)"),
            tr("Duration (ms)", "Durasi (ms)"),
          ][i];
        });
        row.lastElementChild.textContent = tr("Remove", "Hapus");
      }
    }
    $("add").onclick = () => editRow();
    $("reset").onclick = () => {
      $("editor").replaceChildren();
      editRow("Read preferences", 0, 80);
      editRow("Fetch orders", 80, 510);
      editRow("Fetch inventory", 590, 360);
      editRow("Build response", 950, 90);
      $("formNote").textContent = "";
    };
    $("play").onclick = () => {
      $("builder").open = true;
      $("builder").scrollIntoView({ block: "start" });
    };
    $("form").onsubmit = (e) => {
      e.preventDefault();
      try {
        const steps = Array.from($("editor").children, (row) => {
          const [n, s, d] = row.querySelectorAll("input");
          return { name: n.value, start: +s.value, duration: +d.value, parent: 0, failed: false };
        }).sort((a, b) => a.start - b.start);
        need(steps.length, "Add at least one step.", "Tambahkan minimal satu langkah.");
        const duration = steps.reduce((v, r) => Math.max(v, r.start + r.duration), 0);
        const prior = active;
        add([
          {
            version: 1,
            title: $("runName").value,
            example: true,
            spans: [
              { name: "Whole run", start: 0, duration, parent: null, failed: false },
              ...steps,
            ],
          },
        ]);
        base = prior;
        render();
        $("builder").open = false;
        $("report").scrollIntoView();
      } catch (e) {
        $("formNote").textContent = errorMessage(e);
      }
    };
    $("reset").click();
    try {
      originals = initial.traces.map((x) => summarize(normalize(x)));
    } catch (e) {
      $("importNotice").textContent = errorMessage(e);
    }
    function openRegression() {
      if (!regression.length) {
        regression = evidence
          .regressionRuns()
          .flat()
          .map((trace) => summarize(normalize(trace)));
        replaceRuns();
      }
      const half = regression.length / 2;
      const mid = Math.floor(half / 2);
      choose(runs.indexOf(regression[half + mid]), runs.indexOf(regression[mid]));
      evidence.open(regression.slice(0, half), regression.slice(half));
    }
    const evidence = window.SpanPicEvidence({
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
      importGroup,
      getRuns: () => runs,
      getPair: () => [runs[base], runs[active]],
      isDemoRun: (run) => regression.includes(run) || (originals.includes(run) && run.raw.example),
      showDemo: openRegression,
      inspect(run, index) {
        mode = "waterfall";
        choose(runs.indexOf(run));
        reveal(index);
        $("backToGroups").hidden = false;
        $("selected").focus({ preventScroll: true });
        $("detail").scrollIntoView({ block: "start" });
      },
    });
    replaceRuns();
    defaults();
    window.SpanPicViewer = {
      openRegression,
      regressionStats: () => {
        const [before, after] = evidence
          .regressionRuns()
          .map((group) => group.map((trace) => summarize(trace).total));
        return {
          before,
          after,
          beforeMedian: median(before.slice().sort(asc)),
          afterMedian: median(after.slice().sort(asc)),
        };
      },
      openBuilder: () => $("play").click(),
      openFiles: () => $("file").click(),
      compare: (before, current) => {
        if (!runs[current]) return;
        choose(current, before ?? -1);
        $("report").scrollIntoView();
      },
    };
    window.dispatchEvent(new Event("spanpicready"));
    let paused = false,
      revision = null;
    function liveButton() {
      $("pauseLive").textContent = paused
        ? tr("Resume live updates", "Lanjutkan pembaruan")
        : tr("Pause live updates", "Jeda pembaruan");
    }
    async function poll() {
      if (!paused) {
        const abort = new AbortController(),
          timeout = setTimeout(() => abort.abort(), 10000);
        try {
          const response = await fetch(
            "/runs" + (revision === null ? "" : "?since=" + encodeURIComponent(revision)),
            { cache: "no-store", signal: abort.signal, redirect: "error" },
          );
          if (!response.ok) throw Error();
          if (response.status !== 204) {
            const body = await response.json();
            if (!paused && (revision === null || body.revision !== revision)) {
              const current = runs[active],
                baseline = runs[base],
                follow = !current || current === received.at(-1);
              // Match normalized payloads, since the collector and browser may
              // order JSON fields differently. Identical runs are separate samples.
              const old = new Map();
              for (const run of received) {
                const key = JSON.stringify(run.raw);
                if (!old.has(key)) old.set(key, []);
                old.get(key).push(run);
              }
              received = body.traces.map((x) => {
                const raw = normalize(x);
                return old.get(JSON.stringify(raw))?.shift() ?? summarize(raw);
              });
              revision = body.revision;
              replaceRuns();
              const next = follow ? received.at(-1) : current;
              const nextIndex = runs.includes(next) ? runs.indexOf(next) : runs.length - 1;
              if (runs[nextIndex] === current && current) {
                active = nextIndex;
                base = runs.indexOf(baseline);
                render();
              } else choose(nextIndex, runs.indexOf(baseline));
            }
          }
          if (!paused)
            $("liveState").textContent =
              tr("Live · ", "Langsung · ") +
              received.length +
              tr(" runs. Pause to inspect a snapshot.", " proses. Jeda untuk memeriksa rekaman.");
        } catch {
          if (!paused)
            $("liveState").textContent = tr(
              "Waiting for the local collector. Retrying shortly.",
              "Menunggu penerima lokal. Akan mencoba lagi.",
            );
        } finally {
          clearTimeout(timeout);
        }
      }
      setTimeout(poll, 1800);
    }
    if (live) {
      $("liveBar").hidden = false;
      $("pauseLive").onclick = () => {
        paused = !paused;
        liveButton();
        $("liveState").textContent = paused
          ? tr("Paused", "Dijeda")
          : tr("Connecting…", "Menghubungkan…");
      };
      liveButton();
      poll();
    }
    window.addEventListener("languagechange", () => {
      $("storageNote").textContent = $("importNotice").textContent = $("formNote").textContent = "";
      $("groupStatus").textContent = "";
      translateEditor();
      liveButton();
      if (paused) $("liveState").textContent = tr("Paused", "Dijeda");
      render();
    });
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
