// Both usage imports and experiments count cache reads and writes inside the input total.
window.SpanUsage = (() => {
  "use strict";
  const missing = (v) => v == null || (typeof v === "string" && !v.trim());
  function amount(v, integer = false) {
    if (missing(v)) return null;
    if (
      (typeof v !== "number" && typeof v !== "string") ||
      !/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(
        String(v).trim().replace(/^\./, "0."),
      )
    )
      throw Error("number");
    const n = Number(v);
    if (
      !Number.isFinite(n) ||
      n < 0 ||
      n > 1e12 ||
      (integer && !Number.isSafeInteger(n))
    )
      throw Error("range");
    return n;
  }
  const num = (v) => amount(v, true);
  function partialPrice(value) {
    if (missing(value)) return false;
    const flag = String(value).trim().toLowerCase();
    if (flag === "true" || flag === "1") return true;
    if (flag === "false" || flag === "0") return false;
    throw Error("partial");
  }
  function tokens(input, output, cached = 0, write = 0) {
    const row = {
      input: num(input),
      output: num(output),
      cached: num(cached) ?? 0,
      write: num(write) ?? 0,
    };
    if (
      row.input === null ||
      row.output === null ||
      row.input < row.cached + row.write
    )
      throw Error("usage");
    return row;
  }
  function estimate(row, rates) {
    let dollars = 0;
    for (const [key, count] of Object.entries({
      input: row.input - row.cached - row.write,
      output: row.output,
      cached: row.cached,
      write: row.write,
    })) {
      if (!count) continue;
      const rate = amount(rates?.[key]);
      if (rate === null) return null;
      dollars += (count * rate) / 1e6;
    }
    return dollars;
  }
  const money = (n) =>
    n == null
      ? "—"
      : n > 0 && n < 1e-8
        ? "< $0.00000001"
        : "$" + n.toLocaleString("en-US", { maximumFractionDigits: 8 });
  const name = (v) =>
    typeof v === "string"
      ? v
          .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, " ")
          .trim()
          .slice(0, 120)
      : "";
  const leaf = (path) => name(path?.split?.(/[\\/]/).filter(Boolean).pop());
  function day(v) {
    if (typeof v !== "string" || !/^\d{4}-\d\d-\d\d(?:T|$)/.test(v)) return "";
    const date = new Date(v);
    return Number.isFinite(date.getTime())
      ? date.toISOString().slice(0, 10)
      : "";
  }

  // Restrict CSV to a single header and comma-separated rows. Quotes may span lines.
  function csv(s) {
    const rows = [];
    let quoted = false,
      closed = false,
      field = "",
      row = [];
    for (let i = 0; i <= s.length; i++) {
      const c = s[i];
      if (quoted) {
        if (c === undefined) throw Error("csv");
        if (c === '"' && s[i + 1] === '"') {
          field += '"';
          i++;
        } else if (c === '"') {
          quoted = false;
          closed = true;
        } else field += c;
      } else if (c === "," || c === "\n" || c === "\r" || c === undefined) {
        row.push(field);
        field = "";
        closed = false;
        if (row.length > 64) throw Error("csv");
        if (c !== ",") {
          if (row.some((v) => v.trim())) rows.push(row);
          row = [];
        }
        if (rows.length > 100001) throw Error("limit");
      } else if (c === '"' && !field && !closed) quoted = true;
      else if (closed || c === '"') throw Error("csv");
      else field += c;
    }
    const fields = rows.shift()?.map((v) => v.trim().toLowerCase());
    if (!fields || new Set(fields).size !== fields.length) throw Error("csv");
    return rows.map((values) =>
      values.length === fields.length
        ? Object.fromEntries(fields.map((k, i) => [k, values[i]]))
        : null,
    );
  }
  function read(s) {
    const t = s.trim();
    if (!t.startsWith("{") && !t.startsWith("[")) return csv(t);
    try {
      const obj = JSON.parse(t);
      return Array.isArray(obj) ? obj : [obj];
    } catch {
      return t
        .split(/\r?\n/)
        .filter((line) => line.trim())
        .map((line) => {
          try {
            return JSON.parse(line);
          } catch {
            return null;
          }
        });
    }
  }
  const codexCounts = (u) =>
    tokens(
      u.input_tokens,
      u.output_tokens,
      u.cached_input_tokens ?? u.cache_read_input_tokens,
      u.cache_write_input_tokens,
    );
  const keys = ["input", "output", "cached", "write"];
  function load(sources) {
    const records = [],
      requests = new Map(),
      totals = new Map(),
      issues = { skipped: 0, duplicates: 0, other: 0, resets: 0, partial: 0 };
    function add(info, counts, cost, partial = false, key = "") {
      const row = {
        day: day(info.date),
        project: name(info.project),
        model: name(info.model),
        source: info.source,
        ...counts,
        usd: amount(cost),
        partial,
      };
      if (records.length >= 100000) throw Error("limit");
      if (key && requests.has(key)) {
        // A Claude response may appear once per content block. Keep a single final usage.
        const index = requests.get(key);
        if (
          row.input + row.output >=
          records[index].input + records[index].output
        )
          records[index] = row;
        issues.duplicates++;
      } else {
        if (key) requests.set(key, records.length);
        records.push(row);
      }
    }
    function invalid(e) {
      if (e.message === "limit") throw e;
      issues.skipped++;
    }
    function trace(t) {
      if (!Array.isArray(t.spans)) throw Error("trace");
      for (const r of t.spans) {
        if (!r?.usage) {
          if (
            r?.model != null ||
            r?.ttft_ms != null ||
            String(r?.kind).trim().toLowerCase() === "llm"
          )
            issues.skipped++;
          continue;
        }
        try {
          const u = r.usage;
          add(
            {
              source: "SpanPic",
              date: t.timestamp ?? t.date,
              project: t.project || t.title,
              model: r.model,
            },
            tokens(u.input, u.output, u.cached, u.write),
            u.usd,
            (num(u.unpriced) ?? 0) > 0,
          );
        } catch (e) {
          invalid(e);
        }
      }
    }
    for (const [file, s] of sources.entries()) {
      let session = "file:" + file,
        model = "",
        project = "";
      for (const x of read(s)) {
        try {
          if (!x || typeof x !== "object") throw Error("record");
          const p = x.payload ?? {};
          if (Array.isArray(x.traces)) {
            for (const t of x.traces) trace(t);
            continue;
          }
          if (x.spans) {
            trace(x);
            continue;
          }
          if (x.type === "session_meta" || x.type === "thread.started") {
            session = "id:" + (p.id || x.thread_id || "file:" + file);
            project = leaf(p.cwd);
            model = "";
            continue;
          }
          if (x.type === "turn_context") {
            model = name(p.model) || model;
            project = leaf(p.cwd) || project;
            continue;
          }
          const info = {
            source: "Codex",
            date: x.timestamp,
            project,
            model: p.model || model,
          };
          if (x.type === "event_msg" && p.type === "token_count") {
            const u = p.info;
            if (!u) {
              issues.other++;
              continue;
            }
            const total = u.total_token_usage;
            let counts;
            if (total) {
              const current = codexCounts(total),
                prev = totals.get(session);
              if (prev && keys.every((k) => current[k] === prev[k])) {
                issues.duplicates++;
                continue;
              }
              if (prev && keys.some((k) => current[k] < prev[k])) {
                // Ignore older snapshots in overlapping exports rather than counting their totals again.
                issues.resets++;
                continue;
              }
              if (prev) {
                const d = keys.map((k) => current[k] - prev[k]);
                counts = tokens(...d);
              } else if (u.last_token_usage) {
                counts = codexCounts(u.last_token_usage);
                if (keys.some((k) => current[k] !== counts[k]))
                  issues.partial++;
              } else {
                counts = current;
                issues.partial++;
              }
              totals.set(session, current);
            } else {
              counts = codexCounts(u.last_token_usage);
              issues.partial++;
            }
            add(info, counts, null);
            continue;
          }
          if (x.type === "turn.completed" && x.usage) {
            add(info, codexCounts(x.usage), null);
            continue;
          }
          if (x.type === "assistant" && x.message?.usage) {
            const u = x.message.usage,
              read = num(u.cache_read_input_tokens) ?? 0,
              write = num(u.cache_creation_input_tokens) ?? 0,
              base = num(u.input_tokens);
            if (base === null) throw Error("input");
            const id = x.message.id || x.requestId;
            add(
              {
                source: "Claude Code",
                date: x.timestamp,
                project: leaf(x.cwd) || x.project,
                model: x.message.model,
              },
              tokens(base + read + write, u.output_tokens, read, write),
              x.costUSD ?? x.cost_usd,
              false,
              id ? "claude:" + id : "",
            );
            continue;
          }
          if (
            x.input !== undefined ||
            x.input_tokens !== undefined ||
            x.prompt_tokens !== undefined
          ) {
            add(
              {
                source: "Table",
                date: x.timestamp || x.date || x.day,
                project: x.project,
                model: x.model,
              },
              tokens(
                x.input ?? x.input_tokens ?? x.prompt_tokens,
                x.output ?? x.output_tokens ?? x.completion_tokens,
                x.cached ?? x.cached_input_tokens,
                x.write ?? x.cache_write_input_tokens,
              ),
              x.usd ?? x.cost_usd,
              partialPrice(x.partial),
            );
            continue;
          }
          if (x.type) issues.other++;
          else issues.skipped++;
        } catch (e) {
          invalid(e);
        }
      }
    }
    return { records, issues };
  }
  // Repaint just labels when language changes. Form state stays in the user's tab.
  function labels(root, api) {
    const pairs = [];
    return {
      l: (a, b) => {
        pairs.push([a, b]);
        return '<span data-mtext="' + (pairs.length - 1) + '"></span>';
      },
      update: () =>
        root
          .querySelectorAll("[data-mtext]")
          .forEach(
            (el) => (el.textContent = api.tr(...pairs[+el.dataset.mtext])),
          ),
    };
  }
  const rates = ["input", "output", "cached", "write"];
  function priceFields(l) {
    return [
      ["Input", "Input biasa"],
      ["Output", "Output"],
      ["Cache read", "Baca cache"],
      ["Cache write", "Tulis cache"],
    ]
      .map(
        ([en, id], i) =>
          "<label>" +
          l(en, id) +
          '<input type="number" min="0" step="any" placeholder="—" data-rate="' +
          rates[i] +
          '"></label>',
      )
      .join("");
  }
  function readPrices(root) {
    return Object.fromEntries(
      Array.from(root.querySelectorAll("[data-rate]"), (x) => [
        x.dataset.rate,
        x.value,
      ]),
    );
  }
  return {
    amount,
    num,
    tokens,
    estimate,
    money,
    name,
    load,
    labels,
    priceFields,
    readPrices,
  };
})();

window.Lab.register("usage", (root, api) => {
  "use strict";
  const U = window.SpanUsage,
    { l, update } = U.labels(root, api),
    t = api.tr,
    e = api.escape,
    $ = (s) => root.querySelector(s);
  const sample = [
    "date,project,model,input,output,cached,write,usd",
    "2026-05-28,search,example-small,8400,2100,4000,0,0.0092",
    "2026-05-29,search,example-small,13400,3200,6000,0,0.0145",
    "2026-06-01,help,example-large,36000,8400,0,0,0.162",
    "2026-06-01,help,example-large,19400,6000,0,0,0.0982",
    "2026-06-02,search,example-small,7200,1800,2000,0,0.0099",
  ].join("\n");
  root.innerHTML = `<div class="stack mu">
    <section class="card stack">
      <h2>${l("Read a usage log", "Buka catatan pemakaian")}</h2>
      <p>${l("Choose Claude Code or Codex JSONL, SpanPic JSON, or a CSV table. Files stay in this tab. Each import replaces the previous one.", "Pilih JSONL Claude Code atau Codex, JSON SpanPic, atau tabel CSV. File tetap di tab ini. Setiap impor menggantikan data sebelumnya.")}</p>
      <div class="row"><label class="mu-file">${l("Files · up to 24 MiB total", "File · maksimal 24 MiB total")}<input id="mu-file" type="file" accept=".json,.jsonl,.csv,.ndjson" multiple></label>
      <button id="mu-sample">${l("Try sample data", "Coba data simulasi")}</button><button id="mu-clear">${l("Clear", "Bersihkan")}</button></div>
      <details><summary>${l("Paste a table or JSON", "Tempel tabel atau JSON")}</summary>
      <label>${l("Input includes cache reads and writes. Only input and output are required. Use a decimal point. Leave unknown prices blank.", "Input mencakup baca dan tulis cache. Hanya input dan output yang wajib diisi. Gunakan titik untuk desimal. Kosongkan harga yang belum diketahui.")}
      <textarea rows="4" id="mu-paste" spellcheck="false" placeholder="date,project,model,input,output,cached,write,usd&#10;2026-06-01,search,example,1000,50,0,0,"></textarea></label>
      <button class="primary" id="mu-read">${l("Read pasted data", "Baca data")}</button></details>
      <p id="mu-note" role="status" class="muted"></p>
    </section>
    <div class="stack" id="mu-results" hidden>
      <section class="card stack">
        <div class="mu-fields">
          <label>${l("Group by", "Kelompokkan menurut")}<select id="mu-group">
            <option value="day"></option><option value="month"></option><option value="project"></option><option value="model"></option><option value="source"></option>
          </select></label>
          <label>${l("Project", "Proyek")}<select id="mu-project"></select></label>
          <label>Model<select id="mu-model"></select></label>
          <label>${l("From · UTC", "Dari · UTC")}<input id="mu-from" type="date"></label>
          <label>${l("Through · UTC", "Sampai · UTC")}<input id="mu-to" type="date"></label>
        </div>
        <div id="mu-metrics" class="mu-fields"></div><figure id="mu-chart"></figure>
        <div class="table-wrap" tabindex="0"><table><thead id="mu-head"></thead><tbody id="mu-body"></tbody></table></div>
        <div class="row"><button id="mu-prev">←</button><small id="mu-page"></small><button id="mu-next">→</button><button id="mu-export">${l("Save totals (JSON)", "Simpan total (JSON)")}</button></div>
        <p class="muted">${l("Dates use UTC. A date filter excludes undated rows. Exports contain the grouped labels, filters and totals. Review project names before sharing.", "Tanggal memakai UTC. Filter tanggal mengecualikan baris tanpa tanggal. Ekspor memuat label grup, filter, dan total. Periksa nama proyek sebelum membagikan.")}</p>
      </section>
      <section class="card stack">
        <h2>${l("Estimate API spend", "Perkiraan biaya API")}</h2>
        <p>${l("These estimates use API prices. Your subscription bill may differ. A dash means no price. Partial totals only include known amounts.", "Perkiraan ini memakai harga API. Tagihan langganan Anda bisa berbeda. Tanda pisah berarti harga belum diketahui. Subtotal hanya menghitung biaya yang diketahui.")}</p>
        <div class="mu-fields"><label>${l("Limit for filtered rows · USD", "Batas untuk hasil filter · USD")}<input type="number" min="0" step="any" id="mu-budget" placeholder="—"></label><label>${l("Flag rows above this many tokens", "Tandai baris dengan token di atas")}<input type="number" min="0" step="1" id="mu-limit" placeholder="—"></label></div>
        <p id="mu-alert" role="status"></p>
        <details open><summary>${l("Custom prices per million tokens (USD)", "Tarif khusus per sejuta token (USD)")}</summary>
        <p>${l("Set a rate for each category used by this model. SpanPic fills gaps first. Enable repricing to compare a different rate. Enter zero for a free category.", "Isi tarif tiap kategori yang dipakai model ini. SpanPic mengisi biaya yang kosong. Aktifkan hitung ulang untuk mencoba tarif lain. Isi nol jika gratis.")}</p>
        <label>${l("Change rates for", "Ubah tarif untuk")}<select id="mu-rate-model"></select></label>
        <div class="mu-fields" id="mu-rates">${U.priceFields(l)}</div>
        <label class="row"><input type="checkbox" id="mu-reprice">${l("Recalculate even when a cost was recorded", "Hitung ulang meski biaya sudah tercatat")}</label>
        </details>
      </section>
    </div>
    <details class="card"><summary>${l("Estimate tokens before sending a prompt", "Perkirakan token sebelum mengirim prompt")}</summary>
      <label>${l("Paste text here. Nothing is sent.", "Tempel teks di sini. Teks tidak dikirim.")}<textarea id="mu-estimate" rows="4" spellcheck="false"></textarea></label>
      <output id="mu-estimated"></output>
      <p class="muted">${l("Rough guide for English prose, one token per four characters. Code, other languages and model tokenizers can differ substantially.", "Patokan kasar untuk prosa Inggris, satu token tiap empat karakter. Hasil untuk kode, bahasa lain, dan tokenizer tiap model bisa jauh berbeda.")}</p>
    </details></div>`;
  let records = [],
    issues = {},
    prices = new Map(),
    page = 0,
    report = null,
    status = "",
    demo = false,
    request = 0;
  const fmt = (n) => n.toLocaleString(api.lang),
    unk = () => t("Unknown", "Tidak diketahui");
  const select = (key, values, all = false) => {
    const el = $("#mu-" + key),
      prev = el.value;
    el.replaceChildren(
      ...(all ? [new Option(t("All", "Semua"), "*")] : []),
      ...values.map((v) => new Option(v || unk(), "v" + v)),
    );
    if (Array.from(el.options).some((o) => o.value === prev)) el.value = prev;
  };
  function reset() {
    records = [];
    prices.clear();
    page = 0;
    issues = {};
    status = "";
    demo = false;
    report = null;
    request++;
    for (const el of root.querySelectorAll("input,textarea")) {
      el.value = "";
      el.checked = false;
    }
    $("#mu-body").replaceChildren();
    $("#mu-metrics").replaceChildren();
    $("#mu-chart").replaceChildren();
    for (const id of ["project", "model", "rate-model"])
      $("#mu-" + id).replaceChildren();
    $("#mu-group").value = "day";
    $("#mu-results").hidden = true;
    $("#mu-alert").textContent = "";
  }
  const priceFields = () => $("#mu-rates").querySelectorAll("[data-rate]");
  function rates() {
    const saved = prices.get($("#mu-rate-model").value.slice(1));
    for (const field of priceFields())
      field.value = saved?.[field.dataset.rate] ?? "";
  }
  const labels = () => ({
    day: t("Day", "Hari"),
    month: t("Month", "Bulan"),
    project: t("Project", "Proyek"),
    model: "Model",
    source: t("Source", "Sumber"),
  });
  function filters() {
    const models = [...new Set(records.map((r) => r.model))].sort(),
      projects = [...new Set(records.map((r) => r.project))].sort();
    select("project", projects, true);
    select("model", models, true);
    select("rate-model", models);
    rates();
    for (const o of $("#mu-group").options) o.textContent = labels()[o.value];
  }
  function ingest(sources, isSample = false) {
    reset();
    try {
      if (sources.reduce((n, s) => n + s.length, 0) > 24 * 1024 * 1024)
        throw Error("limit");
      ({ records, issues } = U.load(sources));
      if (!records.length) throw Error("empty");
      if (
        ["model", "project"].some(
          (k) => new Set(records.map((r) => r[k])).size > 3000,
        )
      )
        throw Error("limit");
      demo = isSample;
      filters();
      $("#mu-results").hidden = false;
      api.record(
        "usage",
        t("Usage import", "Impor pemakaian"),
        fmt(records.length) + " " + t("rows", "baris"),
      );
    } catch (err) {
      reset();
      status = err.message === "limit" ? "limit" : "empty";
    }
    draw();
  }
  function summary() {
    if (status === "limit")
      return t(
        "Use a smaller export. Limit 100 files, 24 MiB, 100,000 usage rows and 3,000 distinct models or projects.",
        "Gunakan ekspor lebih kecil. Maksimal 100 file, 24 MiB, 100.000 baris, serta 3.000 model atau proyek unik.",
      );
    if (status === "empty")
      return t(
        "No readable usage. Check the format and token counts.",
        "Tidak ada data pemakaian yang bisa dibaca. Periksa format dan jumlah token.",
      );
    if (status === "reading") return t("Reading files…", "Membaca file…");
    if (!records.length) return "";
    const parts = [
      demo ? t("Simulated data.", "Data simulasi.") : "",
      fmt(records.length) + " " + t("usage rows.", "baris pemakaian."),
    ];
    for (const [k, en, id] of [
      ["duplicates", "repeats merged.", "duplikat digabung."],
      ["other", "unrelated events ignored.", "event lain dilewati."],
      [
        "skipped",
        "invalid or missing usage rows skipped.",
        "baris rusak atau tanpa data dilewati.",
      ],
      [
        "resets",
        "older or reset counters skipped. Import each session separately.",
        "penghitung lama atau direset dilewati. Impor tiap sesi terpisah.",
      ],
      [
        "partial",
        "Codex snapshots with limited history. Check file order and completeness.",
        "rekaman Codex dengan riwayat terbatas. Periksa urutan dan kelengkapan file.",
      ],
    ]) {
      if (issues[k]) parts.push(fmt(issues[k]) + " " + t(en, id));
    }
    return parts.filter(Boolean).join(" ");
  }
  function draw() {
    $("#mu-note").textContent = summary();
    $("#mu-estimated").textContent =
      "≈ " +
      fmt(Math.ceil(Array.from($("#mu-estimate").value).length / 4)) +
      " token" +
      t("s", "");
    if (!records.length) return;
    const group = $("#mu-group").value,
      project = $("#mu-project").value,
      model = $("#mu-model").value,
      from = $("#mu-from").value,
      to = $("#mu-to").value;
    const total = () => ({
      rows: 0,
      input: 0,
      output: 0,
      cached: 0,
      write: 0,
      knownUSD: 0,
      priced: 0,
      incomplete: 0,
      large: 0,
    });
    const groups = new Map(),
      all = total(),
      reprice = $("#mu-reprice").checked;
    let budget = null,
      limit = null,
      bad = false;
    try {
      budget = U.amount($("#mu-budget").value);
      limit = U.num($("#mu-limit").value);
      for (const v of prices.values())
        for (const n of Object.values(v)) U.amount(n);
    } catch {
      bad = true;
    }
    if (root.querySelector("input:invalid")) bad = true;
    for (const r of records) {
      if (
        (project !== "*" && project !== "v" + r.project) ||
        (model !== "*" && model !== "v" + r.model) ||
        ((from || to) && !r.day) ||
        (from && r.day < from) ||
        (to && r.day > to)
      )
        continue;
      const k = group === "month" ? r.day.slice(0, 7) : r[group];
      if (!groups.has(k)) groups.set(k, total());
      const rate = prices.get(r.model);
      const override =
        rate &&
        Object.values(rate).some((v) => v !== "") &&
        (reprice || r.usd === null || r.partial);
      let cost = r.usd,
        partial = r.partial;
      if (override && !bad) {
        const est = U.estimate(r, rate);
        if (est !== null || reprice) {
          cost = est;
          partial = est === null;
        }
      }
      for (const g of [groups.get(k), all]) {
        g.rows++;
        for (const field of ["input", "output", "cached", "write"])
          g[field] += r[field];
        if (cost !== null) {
          g.knownUSD += cost;
          g.priced++;
        }
        if (cost === null || partial) g.incomplete++;
        if (limit !== null && r.input + r.output > limit) g.large++;
      }
    }
    const entries = Array.from(groups, ([key, counts]) => ({
      key,
      ...counts,
    })).sort((a, b) =>
      ["day", "month"].includes(group)
        ? b.key.localeCompare(a.key)
        : b.input + b.output - a.input - a.output,
    );
    const price = (g) =>
      g.priced ? U.money(g.knownUSD) + (g.incomplete ? " *" : "") : "—";
    const metrics = [
      [t("Input tokens", "Token masuk"), fmt(all.input)],
      [t("Output tokens", "Token keluar"), fmt(all.output)],
      [
        t("Cache reads / writes", "Baca / tulis cache"),
        fmt(all.cached) + " / " + fmt(all.write),
      ],
      [t("Estimated USD", "Perkiraan USD"), price(all)],
    ];
    $("#mu-metrics").innerHTML = metrics
      .map(
        ([a, b]) =>
          '<div class="mu-stat"><small>' +
          a +
          "</small><strong>" +
          b +
          "</strong></div>",
      )
      .join("");
    // Keep the chart legible on phones. All groups remain available in the table.
    const chart = $("#mu-chart"),
      top = [...entries]
        .sort((a, b) => b.input + b.output - (a.input + a.output))
        .slice(0, 6);
    chart.hidden = !top.length;
    chart.innerHTML =
      "<figcaption>" +
      t(
        "Highest token totals · up to six groups",
        "Total token tertinggi · maksimal enam grup",
      ) +
      "</figcaption>" +
      top
        .map((g) => {
          const n = g.input + g.output,
            peak = top[0].input + top[0].output || 1;
          return (
            '<div class="mu-bar"><span>' +
            e(g.key || unk()) +
            '</span><i aria-hidden="true" style="width:' +
            (100 * n) / peak +
            '%"></i><b>' +
            fmt(n) +
            "</b></div>"
          );
        })
        .join("");
    const alerts = [];
    const incompleteImport = issues.skipped || issues.resets || issues.partial;
    if (incompleteImport)
      alerts.push(
        t(
          "The import may be incomplete. Limits cover the rows shown here.",
          "Hasil impor mungkin belum lengkap. Batas hanya berlaku untuk baris yang tampil.",
        ),
      );
    if (bad)
      alerts.push(
        t(
          "Use valid nonnegative prices and limits. Custom prices are paused.",
          "Gunakan tarif dan batas nonnegatif yang valid. Tarif khusus dijeda.",
        ),
      );
    if (!all.rows)
      alerts.push(t("No matching rows.", "Tidak ada baris yang cocok."));
    if (all.incomplete)
      alerts.push(
        "* " +
          fmt(all.incomplete) +
          " " +
          t(
            "rows lack complete pricing. Treat the total as a lower bound.",
            "baris tanpa tarif lengkap. Total hanya mencakup biaya yang diketahui.",
          ),
      );
    if (budget !== null && all.rows && !bad)
      alerts.push(
        all.knownUSD > budget + 1e-12
          ? t("Over budget by at least ", "Melebihi batas setidaknya ") +
              U.money(all.knownUSD - budget)
          : all.incomplete || incompleteImport
            ? t(
                "Cannot confirm the budget while prices or records are incomplete.",
                "Sisa anggaran belum bisa dipastikan karena tarif atau catatan belum lengkap.",
              )
            : t("Remaining ", "Sisa ") +
              U.money(Math.max(0, budget - all.knownUSD)),
      );
    if (limit !== null && !bad)
      alerts.push(
        fmt(all.large) +
          " " +
          t(
            "rows above the token limit. See the last column.",
            "baris melewati batas token. Lihat kolom terakhir.",
          ),
      );
    $("#mu-alert").textContent = alerts.join(" ");
    $("#mu-alert").className = alerts.length ? "notice" : "muted";
    const columns = [
      labels()[group],
      t("Rows", "Baris"),
      "Input",
      "Output",
      t("Cache read", "Baca cache"),
      t("Cache write", "Tulis cache"),
      "USD",
      ...(limit !== null ? [t("Over limit", "Lewat batas")] : []),
    ];
    $("#mu-head").innerHTML =
      "<tr>" + columns.map((c) => "<th>" + c + "</th>").join("") + "</tr>";
    const pages = Math.ceil(entries.length / 25);
    page = Math.max(0, Math.min(page, pages - 1));
    $("#mu-body").innerHTML = entries
      .slice(page * 25, page * 25 + 25)
      .map(
        (r) =>
          "<tr><th scope='row'>" +
          e(r.key || unk()) +
          "</th>" +
          [r.rows, r.input, r.output, r.cached, r.write]
            .map((v) => "<td>" + fmt(v) + "</td>")
            .join("") +
          "<td>" +
          price(r) +
          "</td>" +
          (limit === null ? "" : "<td>" + fmt(r.large) + "</td>") +
          "</tr>",
      )
      .join("");
    $("#mu-prev").disabled = !page;
    $("#mu-next").disabled = page + 1 >= pages;
    $("#mu-prev").ariaLabel = t("Previous page", "Sebelumnya");
    $("#mu-next").ariaLabel = t("Next page", "Berikutnya");
    $("#mu-page").textContent = pages ? page + 1 + " / " + pages : "0 / 0";
    $("#mu-export").disabled = !all.rows || bad;
    report = {
      simulated: demo,
      group,
      filters: {
        project: project === "*" ? null : project.slice(1),
        model: model === "*" ? null : model.slice(1),
        from,
        to,
        budgetUSD: budget,
        tokenLimit: limit,
      },
      importNotes: issues,
      customRatesPerMillionUSD: Object.fromEntries(
        Array.from(prices).filter(([k]) => model === "*" || model === "v" + k),
      ),
      reprice,
      totals: all,
      groups: entries,
    };
  }
  $("#mu-file").onchange = async (ev) => {
    const files = Array.from(ev.target.files);
    if (!files.length) return;
    reset();
    const id = request;
    status = "reading";
    draw();
    if (
      files.length > 100 ||
      files.reduce((n, f) => n + f.size, 0) > 24 * 1024 * 1024
    ) {
      status = "limit";
      draw();
      return;
    }
    try {
      const sources = await Promise.all(files.map((f) => f.text()));
      if (id === request) ingest(sources);
    } catch {
      if (id === request) {
        status = "empty";
        draw();
      }
    }
  };
  $("#mu-read").onclick = () => {
    const pasted = $("#mu-paste").value;
    ingest([pasted]);
    if (!records.length) $("#mu-paste").value = pasted;
  };
  $("#mu-sample").onclick = () => ingest([sample], true);
  $("#mu-clear").onclick = () => {
    reset();
    draw();
  };
  $("#mu-estimate").oninput = draw;
  $("#mu-rate-model").onchange = rates;
  $("#mu-rates").oninput = () => {
    prices.set(
      $("#mu-rate-model").value.slice(1),
      U.readPrices($("#mu-rates")),
    );
    draw();
  };
  for (const k of [
    "group",
    "model",
    "project",
    "from",
    "to",
    "budget",
    "limit",
    "reprice",
  ])
    $("#mu-" + k).oninput = () => {
      page = 0;
      draw();
    };
  $("#mu-prev").onclick = () => {
    page--;
    draw();
  };
  $("#mu-next").onclick = () => {
    page++;
    draw();
  };
  $("#mu-export").onclick = () =>
    api.download(
      "spanpic-usage.json",
      JSON.stringify(report, null, 2),
      "application/json",
    );
  const translate = () => {
    update();
    if (records.length) filters();
    draw();
  };
  translate();
  return translate;
});
