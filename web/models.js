// Run requests only from a side's Send button. Reopening a comparison never restores
// a destination or a key. A pasted answer takes exactly the same checks as a live one.
window.Lab.register("models", (root, api) => {
  "use strict";
  const U = window.SpanUsage,
    { l, update } = U.labels(root, api),
    t = api.tr,
    e = api.escape,
    $ = (s) => root.querySelector(s);
  const ids = ["a", "b"];
  const defaults = {
    chat: "https://api.openai.com/v1/chat/completions",
    ollama: "http://localhost:11434/api/chat",
  };
  const numberField = (key, label, step = "1") =>
    "<label>" +
    label +
    '<input data-key="' +
    key +
    '" type="number" min="0" step="' +
    step +
    '" placeholder="—"></label>';
  function side(id) {
    const title = id.toUpperCase();
    return `<section class="card stack mx-side" id="mx-${id}" aria-label="${title}">
     <h2>${l("Answer", "Jawaban")} ${title}</h2>
     <label>${l("Model name", "Nama model")}<input data-key="model" autocomplete="off" spellcheck="false" maxlength="120"></label>
     <details class="mx-end">
       <summary>${l("Send to a model instead of pasting", "Kirim langsung ke model")}</summary>
       <div class="stack">
         <label>${l("API format", "Format API")}<select data-key="type"><option value="chat">OpenAI Chat Completions</option><option value="ollama">Ollama /api/chat</option></select></label>
         <label>${l("Full endpoint URL", "URL endpoint lengkap")}<input data-key="endpoint" type="url" value="${defaults.chat}" autocomplete="off" spellcheck="false"></label>
         <label>${l("Bearer key, if required", "Kunci Bearer jika diperlukan")}<input data-key="secret" type="password" autocomplete="new-password" autocapitalize="off" spellcheck="false"></label>
         <p class="muted">${l("Use a trusted endpoint and a limited test key. Only the shared prompt, model name and request options go in the body. The key goes in the Authorization header and clears after sending. Providers may store inputs or charge for use.", "Gunakan endpoint tepercaya dan kunci uji terbatas. Isi permintaan hanya memuat prompt, nama model, dan opsi. Kunci dikirim lewat header Authorization dan dikosongkan setelah dikirim. Penyedia bisa menyimpan input atau mengenakan biaya.")}</p>
         <div class="row"><button class="primary" data-act="send">${l("Send prompt", "Kirim prompt")} ${title}</button><button data-act="stop" hidden>${l("Stop waiting", "Berhenti menunggu")}</button></div>
         <small class="muted">${l("One request, up to 90 seconds. Stopping here may leave a job running at the provider. If the browser blocks access, paste the answer below.", "Satu permintaan, maksimal 90 detik. Menghentikan penantian belum tentu menghentikan proses di penyedia. Jika browser memblokir akses, tempel jawaban di bawah.")}</small>
       </div>
     </details>
     <p class="mx-status" role="status" hidden></p>
     <label>${l("Response", "Respons")} ${title}<textarea data-key="answer" rows="7" spellcheck="false" maxlength="300000"></textarea></label>
     <div class="mu-fields">
       ${numberField("ms", l("Elapsed ms", "Durasi ms"), "any")}
       ${numberField("input", l("Input tokens", "Token masuk"))}
       ${numberField("output", l("Output tokens", "Token keluar"))}
     </div>
     <details><summary>${l("Cache and prices per million tokens (USD)", "Cache dan tarif per sejuta token (USD)")}</summary>
       <p>${l("Include both cache counts in the input total. Set a price for each category used. Leave unknowns blank.", "Jumlah input sudah mencakup token baca dan tulis cache. Isi tarif tiap kategori yang dipakai. Kosongkan jika belum tahu.")}</p>
       <div class="mu-fields">${numberField("cached", l("Tokens read from cache", "Token dibaca dari cache"))}${numberField("write", l("Tokens written to cache", "Token ditulis ke cache"))}${U.priceFields(l)}</div>
     </details>
     <div class="row mx-review"><label>${l("Your rating", "Nilai Anda")}<select data-key="rating"><option value="">—</option>${[1, 2, 3, 4, 5].map((n) => '<option value="' + n + '">' + n + " / 5</option>").join("")}</select></label>
     <label>${l("Reason", "Alasan")}<input data-key="note" maxlength="1000"></label></div>
     <div class="mx-checks"></div>
   </section>`;
  }
  root.innerHTML = `<div class="stack mx">
   <section class="card stack">
     <div class="row"><button id="mx-example">${l("Try two sample answers", "Coba dua contoh jawaban")}</button>
       <label class="mu-file">${l("Reopen comparison", "Buka ulang perbandingan")}<input type="file" id="mx-file" accept=".json"></label>
       <button id="mx-clear">${l("Clear", "Bersihkan")}</button></div>
     <p id="mx-state" role="status" hidden></p>
     <label>${l("Same prompt for both answers", "Prompt yang sama untuk kedua jawaban")}<textarea rows="3" id="mx-prompt" spellcheck="false" maxlength="100000"></textarea></label>
     <p class="muted">${l("Paste two responses or send one request on each side. Only a confirmed Send makes a network request. Changing this prompt does not rerun either model.", "Tempel dua jawaban atau kirim satu permintaan di tiap sisi. Permintaan jaringan hanya berjalan setelah Anda mengonfirmasi pengiriman. Mengubah prompt tidak menjalankan model lagi.")}</p>
     <details><summary>${l("What should a good answer contain?", "Apa saja syarat jawaban yang baik?")}</summary>
       <div class="grid">
         <label>${l("Must include, one phrase per line", "Wajib ada, satu frasa per baris")}<textarea rows="2" id="mx-must" maxlength="4000"></textarea></label>
         <label>${l("Must avoid, one phrase per line", "Hindari, satu frasa per baris")}<textarea rows="2" id="mx-avoid" maxlength="4000"></textarea></label>
       </div>
       <div class="row"><label><input type="checkbox" id="mx-json"> ${l("Require valid JSON", "Harus berupa JSON yang valid")}</label>
       <label><input type="checkbox" id="mx-case"> ${l("Match case", "Bedakan huruf besar dan kecil")}</label></div>
       <label>${l("Reference answer for an exact match (optional)", "Jawaban acuan untuk pencocokan persis (opsional)")}<textarea id="mx-exact" rows="2" maxlength="100000"></textarea></label>
       <label>${l("How will you rate the answers? (optional)", "Bagaimana Anda menilai jawaban? (opsional)")}<input id="mx-rubric" maxlength="1000"></label>
       <small class="muted">${l("Each phrase is a literal substring check. Exact matching trims outer whitespace. A JSON check tests syntax only. Read both answers before rating their usefulness from 1 to 5.", "Tiap frasa dicari sebagai potongan teks. Pencocokan persis mengabaikan spasi di awal dan akhir. Pemeriksaan JSON hanya menguji sintaks. Baca kedua jawaban sebelum memberi nilai kegunaan dari 1 sampai 5.")}</small>
     </details>
   </section>
   <div class="grid">${ids.map(side).join("")}</div>
   <section class="card stack">
     <h2>${l("Compare answers", "Bandingkan jawaban")}</h2>
     <div id="mx-summary" class="table-wrap" aria-live="polite"></div>
     <p class="muted">${l("Live times include network and generation. A single run can vary. Prices use your rates and returned or entered token counts. A dash means unknown. Repeat with the same checks before choosing a model.", "Durasi mencakup jaringan dan pembuatan jawaban. Hasil satu percobaan bisa berubah. Biaya memakai tarif Anda dan jumlah token dari respons atau input manual. Tanda pisah berarti belum diketahui. Ulangi pengujian dengan kriteria yang sama sebelum memilih model.")}</p>
     <div class="row"><button class="primary" id="mx-export">${l("Save comparison", "Simpan perbandingan")}</button><button id="mx-copy">${l("Copy metrics only", "Salin metrik saja")}</button></div>
     <small class="muted">${l("The JSON includes your prompt, responses, checks, model names, notes and measurements. It excludes endpoint URLs and key fields. Inspect the text for sensitive data before sharing.", "File JSON memuat prompt, jawaban, kriteria, nama model, catatan, dan hasil ukur. URL tujuan dan kolom kunci tidak disertakan. Periksa teks sebelum membagikannya.")}</small>
   </section></div>`;
  const panel = (id) => $("#mx-" + id),
    field = (id, k) => panel(id).querySelector('[data-key="' + k + '"]'),
    act = (id, k) => panel(id).querySelector('[data-act="' + k + '"]');
  const sideKeys = [
    "model",
    "answer",
    "ms",
    "input",
    "output",
    "cached",
    "write",
    "rating",
    "note",
  ];
  const textKeys = ["prompt", "must", "avoid", "exact", "rubric"];
  let sample = false,
    loadError = false,
    loading = false,
    snapshot = null;
  const state = Object.fromEntries(
    ids.map((id) => [
      id,
      { status: "", active: null, prompt: null, source: "manual", at: null },
    ]),
  );
  const lines = (s) => [
    ...new Set(
      s
        .split(/\r?\n/)
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  ];
  function evaluate(answer, rules) {
    if (!answer.trim()) return [];
    const fold = (s) => (rules.matchCase ? s : s.toLowerCase()),
      text = fold(answer);
    const checks = [];
    for (const phrase of lines(rules.must))
      checks.push({
        check: "include",
        phrase,
        pass: text.includes(fold(phrase)),
      });
    for (const phrase of lines(rules.avoid))
      checks.push({
        check: "exclude",
        phrase,
        pass: !text.includes(fold(phrase)),
      });
    if (rules.json) {
      let pass = true;
      try {
        JSON.parse(answer);
      } catch {
        pass = false;
      }
      checks.push({ check: "json", pass });
    }
    if (rules.exact.trim())
      checks.push({
        check: "exact",
        pass: text.trim() === fold(rules.exact.trim()),
      });
    return checks;
  }
  function message(status) {
    const messages = {
      waiting: ["Waiting for the response…", "Menunggu jawaban…"],
      invalid: [
        "Enter a prompt and model name first.",
        "Isi prompt dan nama model terlebih dahulu.",
      ],
      endpoint: [
        "Use an HTTPS URL or a local HTTP loopback address. Remove user info, query parameters and fragments.",
        "Gunakan URL HTTPS atau alamat loopback HTTP lokal. Hapus info pengguna, parameter kueri, dan fragmen.",
      ],
      network: [
        "No readable response. Check the URL, service and browser CORS policy. You can paste an answer here instead. The previous fields are unchanged.",
        "Respons tidak bisa dibaca. Periksa URL, layanan, dan kebijakan CORS browser. Anda juga bisa menempel jawaban. Isian sebelumnya tetap utuh.",
      ],
      shape: [
        "Expected a non-streaming text response under 2 MiB. The previous fields are unchanged.",
        "Diperlukan respons teks nonstreaming di bawah 2 MiB. Isian sebelumnya tetap utuh.",
      ],
      echoedKey: [
        "The reply included your key, so it was discarded. Check the endpoint before trying again.",
        "Jawaban berisi kunci Anda dan sudah dibuang. Periksa alamat layanan sebelum mencoba lagi.",
      ],
      stopped: [
        "Stopped waiting. Previous fields are unchanged.",
        "Penantian dihentikan. Isian sebelumnya tetap utuh.",
      ],
      timeout: [
        "Timed out after 90 seconds. Previous fields are unchanged.",
        "Waktu tunggu habis setelah 90 detik. Isian sebelumnya tetap utuh.",
      ],
      received: ["Response received.", "Jawaban diterima."],
      incomplete: [
        "The provider reported a truncated or unfinished response. Check the text.",
        "Penyedia melaporkan jawaban terpotong atau belum selesai. Periksa teksnya.",
      ],
      counts: [
        "Response received without complete token counts. Enter them manually if available.",
        "Jawaban diterima tanpa jumlah token lengkap. Isi manual jika tersedia.",
      ],
    };
    return messages[status] ? t(...messages[status]) : status;
  }
  const number = (v, d = 2) =>
    v === null ? "—" : v.toLocaleString(api.lang, { maximumFractionDigits: d });
  function readSide(id, rules) {
    const s = state[id],
      values = Object.fromEntries(sideKeys.map((k) => [k, field(id, k).value])),
      rates = U.readPrices(panel(id));
    const checks = evaluate(values.answer, rules),
      stale = s.prompt !== null && s.prompt !== rules.prompt;
    let ms = null,
      input = null,
      output = null,
      cost = null,
      invalid = !!panel(id).querySelector("input:invalid");
    try {
      ms = U.amount(values.ms);
      input = U.num(values.input);
      output = U.num(values.output);
      const cache = U.num(values.cached) ?? 0,
        write = U.num(values.write) ?? 0;
      for (const v of Object.values(rates)) U.amount(v);
      if (input !== null && input < cache + write) invalid = true;
      if (input !== null && output !== null)
        cost = U.estimate(U.tokens(input, output, cache, write), rates);
    } catch {
      invalid = true;
    }
    const notes = [message(s.status)];
    if (stale)
      notes.push(
        t(
          "The prompt changed since this answer was recorded. Run again or replace the answer.",
          "Prompt berubah sejak jawaban direkam. Jalankan lagi atau ganti jawaban.",
        ),
      );
    if (invalid)
      notes.push(
        t(
          "Check the numbers. Token counts must be whole and include cache reads and writes in the input total.",
          "Periksa angka. Jumlah token harus bulat. Total input mencakup baca dan tulis cache.",
        ),
      );
    const status = panel(id).querySelector(".mx-status");
    status.textContent = notes.filter(Boolean).join(" ");
    status.hidden = !status.textContent;
    status.className = "mx-status " + (invalid || stale ? "error" : "notice");
    const labels = {
      include: t("Includes", "Memuat"),
      exclude: t("Avoids", "Menghindari"),
      json: t("Valid JSON", "JSON valid"),
      exact: t("Exact match", "Cocok persis"),
    };
    panel(id).querySelector(".mx-checks").innerHTML = checks
      .map(
        (c) =>
          '<div class="' +
          (c.pass ? "mx-pass" : "mx-fail") +
          '">' +
          (c.pass ? t("Pass", "Lulus") : t("Fail", "Gagal")) +
          " · " +
          labels[c.check] +
          (c.phrase ? " “" + e(c.phrase) + "”" : "") +
          "</div>",
      )
      .join("");
    const score = checks.length
      ? checks.filter((c) => c.pass).length + " / " + checks.length
      : "—";
    const method = {
      manual: t("Pasted / edited", "Tempel / sunting"),
      sample: t("Sample", "Contoh"),
      chat: "Chat Completions",
      ollama: "Ollama",
    };
    const metrics = [
      values.model || "—",
      values.answer.trim() ? method[s.source] || method.manual : "—",
      number(ms),
      number(input),
      number(output),
      invalid ? "—" : U.money(cost),
      score,
      values.rating ? values.rating + " / 5" : "—",
    ];
    return {
      invalid,
      stale,
      metrics,
      data: {
        ...values,
        rates,
        source: s.source,
        receivedAt: s.at,
        checks,
        estimatedUSD: cost,
      },
    };
  }
  function draw() {
    const rules = Object.fromEntries(textKeys.map((k) => [k, panel(k).value]));
    rules.json = panel("json").checked;
    rules.matchCase = panel("case").checked;
    const result = ids.map((id) => readSide(id, rules)),
      busy = ids.some((id) => state[id].active) || loading;
    const labels = [
      "Model",
      t("Source", "Sumber"),
      t("Elapsed ms", "Durasi ms"),
      "Input",
      "Output",
      t("Estimated USD", "Perkiraan USD"),
      t("Checks passed", "Syarat terpenuhi"),
      t("Your rating", "Nilai Anda"),
    ];
    $("#mx-summary").innerHTML =
      "<table><thead><tr><th>" +
      t("Measure", "Ukuran") +
      "</th><th>A</th><th>B</th></tr></thead><tbody>" +
      labels
        .map(
          (k, i) =>
            '<tr><th scope="row">' +
            k +
            "</th>" +
            result.map((r) => "<td>" + e(r.metrics[i]) + "</td>").join("") +
            "</tr>",
        )
        .join("") +
      "</tbody></table>";
    snapshot = {
      format: "spanpic-experiment-v1",
      sample,
      rules,
      answers: result.map((r) => r.data),
    };
    for (const id of ids) {
      const active = !!state[id].active;
      for (const el of panel(id).querySelectorAll("input,textarea,select"))
        el.disabled = active || loading;
      act(id, "send").disabled = active || loading;
      act(id, "stop").hidden = !active;
    }
    for (const k of ["prompt", "file", "clear", "example"])
      panel(k).disabled = busy;
    const invalid = result.some((r) => r.invalid || r.stale);
    const empty = !result.some((r) => r.data.answer.trim());
    panel("export").disabled = panel("copy").disabled =
      busy || invalid || empty;
    const msg = loadError
      ? t(
          "Could not reopen that file. Choose a SpanPic comparison JSON under 8 MiB.",
          "File tidak dapat dibuka. Pilih JSON perbandingan SpanPic di bawah 8 MiB.",
        )
      : sample
        ? t(
            "This comparison started with simulated answers and prices. Check the rates before using it with real data.",
            "Perbandingan ini berawal dari jawaban dan harga simulasi. Periksa tarif sebelum memakai data asli.",
          )
        : "";
    panel("state").hidden = !msg;
    panel("state").className = loadError ? "error" : "notice";
    panel("state").textContent = msg;
  }
  function endpoint(value) {
    const url = new URL(value.trim());
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (
      (url.protocol !== "https:" && !(url.protocol === "http:" && local)) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      throw Error("endpoint");
    return url.href;
  }
  async function jsonResponse(response) {
    const reader = response.body.getReader(),
      decoder = new TextDecoder();
    let size = 0,
      body = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 2 * 1024 * 1024) {
        await reader.cancel();
        throw Error("shape");
      }
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode());
  }
  async function send(id) {
    const s = state[id];
    if (s.active) return;
    const prompt = panel("prompt").value,
      model = field(id, "model").value.trim(),
      mode = field(id, "type").value;
    if (!prompt.trim() || !model) {
      s.status = "invalid";
      draw();
      return;
    }
    let url;
    try {
      url = endpoint(field(id, "endpoint").value);
    } catch {
      s.status = "endpoint";
      draw();
      return;
    }
    const secret = field(id, "secret").value.trim();
    const disclosure = secret
      ? t("The Bearer key is included.", "Kunci Bearer ikut dikirim.")
      : t("No Bearer key.", "Tanpa kunci Bearer.");
    if (
      !window.confirm(
        t(
          "Send this prompt and model name to",
          "Kirim prompt dan nama model ke",
        ) +
          "\n" +
          url +
          "\n\n" +
          model +
          "\n" +
          disclosure +
          " " +
          t(
            "The provider may charge for this request. A successful reply replaces this side’s response and rating.",
            "Penyedia mungkin menagih permintaan ini. Jika berhasil, jawaban dan nilai di sisi ini akan diganti.",
          ),
      )
    )
      return;
    const control = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      control.abort();
    }, 90000);
    s.active = control;
    s.status = "waiting";
    field(id, "secret").value = "";
    draw();
    try {
      const headers = { "Content-Type": "application/json" };
      if (secret) headers.Authorization = "Bearer " + secret;
      const start = performance.now();
      const response = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: prompt }],
          stream: false,
        }),
        signal: control.signal,
        redirect: "error",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        cache: "no-store",
      });
      if (!response.ok) {
        s.status =
          "HTTP " +
          response.status +
          " · " +
          t("Previous fields unchanged.", "Isian sebelumnya tetap utuh.");
        return;
      }
      let obj;
      try {
        obj = await jsonResponse(response);
      } catch (err) {
        if (control.signal.aborted) throw err;
        s.status = "shape";
        return;
      }
      const duration = Math.round((performance.now() - start) * 10) / 10,
        ollama = mode === "ollama";
      const choice = obj?.choices?.[0],
        answer = ollama ? obj?.message?.content : choice?.message?.content;
      if (
        typeof answer !== "string" ||
        !answer.trim() ||
        answer.length > 300000
      ) {
        s.status = "shape";
        return;
      }
      if (secret && answer.includes(secret)) {
        s.status = "echoedKey";
        return;
      }
      const incomplete = ollama
        ? obj.done === false || obj.done_reason === "length"
        : choice.finish_reason === "length";
      let counts = null;
      try {
        const u = obj.usage;
        counts = ollama
          ? U.tokens(obj.prompt_eval_count, obj.eval_count)
          : U.tokens(
              u.prompt_tokens,
              u.completion_tokens,
              u.prompt_tokens_details?.cached_tokens ?? 0,
            );
      } catch {}
      s.source = mode;
      s.at = new Date().toISOString();
      s.prompt = prompt;
      s.status = incomplete ? "incomplete" : counts ? "received" : "counts";
      field(id, "answer").value = answer;
      field(id, "ms").value = duration;
      for (const k of ["input", "output", "cached", "write"])
        field(id, k).value = counts?.[k] ?? "";
      field(id, "rating").value = field(id, "note").value = "";
      api.record(
        "models",
        t("Model response", "Respons model"),
        duration + " ms",
      );
    } catch {
      s.status = control.signal.aborted
        ? timedOut
          ? "timeout"
          : "stopped"
        : "network";
    } finally {
      clearTimeout(timer);
      s.active = null;
      draw();
    }
  }
  function restore(data) {
    const rules = data?.rules,
      answers = data?.answers;
    if (
      data?.format !== "spanpic-experiment-v1" ||
      !rules ||
      !Array.isArray(answers) ||
      answers.length !== 2
    )
      throw Error("format");
    const valid = (v, n) => typeof v === "string" && v.length <= n;
    if (!textKeys.every((k) => valid(rules[k], panel(k).maxLength)))
      throw Error("rules");
    for (const a of answers) {
      if (
        !a ||
        !sideKeys.every((k) =>
          valid(
            a[k],
            field("a", k).maxLength > 0 ? field("a", k).maxLength : 80,
          ),
        )
      )
        throw Error("answer");
      if (
        !a.rates ||
        !["input", "output", "cached", "write"].every((k) =>
          valid(a.rates[k], 80),
        )
      )
        throw Error("rates");
      if (!["", "1", "2", "3", "4", "5"].includes(a.rating))
        throw Error("rating");
      for (const k of ["input", "output", "cached", "write"]) {
        U.num(a[k]);
        U.amount(a.rates[k]);
      }
      U.amount(a.ms);
    }
    for (const k of textKeys) panel(k).value = rules[k];
    panel("json").checked = rules.json === true;
    panel("case").checked = rules.matchCase === true;
    for (const [i, id] of ids.entries()) {
      const a = answers[i];
      for (const k of sideKeys) field(id, k).value = a[k];
      for (const rate of panel(id).querySelectorAll("[data-rate]"))
        rate.value = a.rates[rate.dataset.rate];
      field(id, "secret").value = "";
      field(id, "type").value = "chat";
      field(id, "endpoint").value = defaults.chat;
      panel(id).querySelector(".mx-end").open = false;
      const source = ["sample", "chat", "ollama"].includes(a.source)
        ? a.source
        : "manual";
      Object.assign(state[id], {
        source,
        prompt: a.answer ? rules.prompt : null,
        status: "",
        at:
          typeof a.receivedAt === "string" &&
          /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(a.receivedAt)
            ? a.receivedAt
            : null,
      });
    }
    sample = data.sample === true;
    loadError = false;
  }
  function fixture(example) {
    const rules = {
      prompt: example
        ? 'Return one JSON object with the number of minutes in two hours. Use the key "minutes".'
        : "",
      must: example ? '"minutes"\n120' : "",
      avoid: example ? "hours" : "",
      exact: "",
      rubric: example
        ? t(
            "Give 5 if a parser can use the answer directly and the value is correct.",
            "Beri 5 jika jawaban bisa langsung dibaca parser dan nilainya benar.",
          )
        : "",
      json: example,
    };
    const answers = ids.map((id) => {
      const a = Object.fromEntries(sideKeys.map((k) => [k, ""]));
      a.rates = { input: "", output: "", cached: "", write: "" };
      if (example) {
        Object.assign(a, {
          source: "sample",
          model: "example-" + id,
          answer: id === "a" ? '{"minutes":120}' : "Two hours is 120 minutes.",
          ms: id === "a" ? "870" : "510",
          input: "32",
          output: id === "a" ? "8" : "7",
          rating: id === "a" ? "5" : "2",
        });
        a.rates.input = "2";
        a.rates.output = "6";
      }
      return a;
    });
    panel("must").closest("details").open = example;
    restore({
      format: "spanpic-experiment-v1",
      sample: example,
      rules,
      answers,
    });
    draw();
  }
  for (const id of ids) {
    act(id, "send").onclick = () => send(id);
    act(id, "stop").onclick = () => state[id].active?.abort();
    field(id, "type").onchange = () => {
      field(id, "endpoint").value = defaults[field(id, "type").value];
      field(id, "secret").value = "";
    };
    field(id, "endpoint").oninput = () => {
      field(id, "secret").value = "";
    };
    panel(id).oninput = (ev) => {
      const key = ev.target.dataset.key,
        s = state[id];
      if (["answer", "model"].includes(key)) {
        s.source = "manual";
        s.at = null;
        s.status = "";
        if (key === "answer")
          s.prompt = ev.target.value ? panel("prompt").value : null;
      }
    };
  }
  root.addEventListener("input", draw);
  window.addEventListener("pagehide", () => {
    for (const id of ids) field(id, "secret").value = "";
  });
  panel("clear").onclick = () => fixture(false);
  panel("example").onclick = () => fixture(true);
  panel("copy").onclick = () =>
    api.copy(
      JSON.stringify(
        snapshot.answers.map((a) => ({
          model: a.model,
          ms: a.ms || null,
          input: a.input || null,
          output: a.output || null,
          estimatedUSD: a.estimatedUSD,
          passed: a.checks.filter((c) => c.pass).length,
          checks: a.checks.length,
          rating: a.rating || null,
        })),
        null,
        2,
      ),
    );
  panel("export").onclick = () =>
    api.download(
      "spanpic-comparison.json",
      JSON.stringify(snapshot, null, 2),
      "application/json",
    );
  panel("file").onchange = async (ev) => {
    const file = ev.target.files[0];
    if (!file) return;
    loading = true;
    draw();
    try {
      if (file.size > 8 * 1024 * 1024) throw Error("size");
      restore(JSON.parse(await file.text()));
    } catch {
      loadError = true;
    } finally {
      ev.target.value = "";
      loading = false;
      draw();
    }
  };
  const translate = () => {
    update();
    draw();
  };
  translate();
  return translate;
});
