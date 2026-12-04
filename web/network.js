// HAR analysis stays local. Only the Send button starts a request.
(() => {
  "use strict";
  const count = (x) => (Number.isFinite(x) && x >= 0 ? x : null);
  const bytes = (n) =>
    n === null
      ? "—"
      : n >= 1048576
        ? (n / 1048576).toFixed(2) + " MiB"
        : n >= 1024
          ? (n / 1024).toFixed(1) + " KiB"
          : n + " B";
  const ms = (n) => (n === null ? "—" : Math.round(n) + " ms");
  function aggregate(entries) {
    const groups = new Map();
    let start = Infinity,
      end = -Infinity,
      failed = 0,
      known = 0,
      body = 0,
      decoded = 0,
      knownDecoded = 0,
      clocks = 0,
      skipped = 0,
      requests = 0;
    for (const e of entries) {
      let url;
      try {
        url = new URL(e.request.url);
      } catch {
        skipped++;
        continue;
      }
      if (!["https:", "http:"].includes(url.protocol) || !e.response) {
        skipped++;
        continue;
      }
      const method = String(e.request.method || "GET")
        .toUpperCase()
        .slice(0, 20);
      const key = method + " " + url.origin + url.pathname;
      if (!groups.has(key))
        groups.set(key, {
          key,
          hits: 0,
          failed: 0,
          time: null,
          body: null,
          decoded: null,
          wait: null,
          status: new Set(),
          type: String(e.response.content?.mimeType ?? "")
            .split(";")[0]
            .slice(0, 70),
          timed: 0,
          measured: 0,
          decodedCount: 0,
        });
      const g = groups.get(key),
        status = e.response.status,
        at = Date.parse(e.startedDateTime),
        duration = count(e.time),
        size = count(e.response.bodySize),
        raw = count(e.response.content?.size),
        wait = count(e.timings?.wait);
      requests++;
      g.hits++;
      g.status.add(
        Number.isInteger(status) && status >= 100 && status <= 599
          ? status
          : "—",
      );
      if (!Number.isInteger(status) || status < 100 || status >= 400) {
        g.failed++;
        failed++;
      }
      if (duration !== null) {
        g.time = (g.time ?? 0) + duration;
        g.timed++;
        if (Number.isFinite(at)) {
          start = Math.min(start, at);
          end = Math.max(end, at + duration);
          clocks++;
        }
      }
      if (wait !== null) g.wait = Math.max(g.wait ?? 0, wait);
      if (size !== null) {
        g.body = (g.body ?? 0) + size;
        body += size;
        known++;
        g.measured++;
      }
      if (raw !== null) {
        g.decoded = (g.decoded ?? 0) + raw;
        g.decodedCount++;
        decoded += raw;
        knownDecoded++;
      }
    }
    return {
      groups,
      requests,
      failed,
      skipped,
      known,
      knownDecoded,
      clocks,
      elapsed: clocks ? end - start : null,
      body: known ? body : null,
      decoded: knownDecoded ? decoded : null,
      repeats: requests - groups.size,
    };
  }
  function sample(second) {
    const calls = second
      ? [
          ["/shop", 200, 0, 125, 8400],
          ["/items", 200, 125, 195, 6400],
          ["/hero.webp", 200, 125, 320, 65000],
        ]
      : [
          ["/shop", 200, 0, 125, 8400],
          ["/items", 503, 125, 350, 120],
          ["/items", 200, 480, 195, 6400],
          ["/hero.jpg", 200, 125, 720, 850000],
        ];
    return aggregate(
      calls.map(([path, status, offset, time, bodySize]) => ({
        request: { method: "GET", url: "https://example.test" + path },
        response: {
          status,
          bodySize,
          content: {
            size: bodySize,
            mimeType: path.includes(".")
              ? "image/" + path.split(".").pop()
              : "application/json",
          },
        },
        startedDateTime: new Date(1700000000000 + offset).toISOString(),
        time,
        timings: { wait: Math.round(time * 0.6) },
      })),
    );
  }
  function pointerParts(pointer) {
    if (!pointer) return [];
    if (!pointer.startsWith("/") || /~(?![01])/.test(pointer)) return null;
    return pointer
      .slice(1)
      .split("/")
      .map((x) => x.replace(/~1/g, "/").replace(/~0/g, "~"));
  }
  function lookup(value, parts) {
    for (const key of parts) {
      if (
        value === null ||
        typeof value !== "object" ||
        !Object.hasOwn(value, key) ||
        (Array.isArray(value) && !/^(0|[1-9]\d*)$/.test(key))
      )
        return undefined;
      value = value[key];
    }
    return value;
  }
  function equal(a, b) {
    const queue = [[a, b]];
    while (queue.length) {
      const [x, y] = queue.pop();
      if (x === y) continue;
      if (
        !x ||
        !y ||
        typeof x !== "object" ||
        typeof y !== "object" ||
        Array.isArray(x) !== Array.isArray(y)
      )
        return false;
      const keys = Object.keys(x);
      if (keys.length !== Object.keys(y).length) return false;
      for (const k of keys) {
        if (!Object.hasOwn(y, k)) return false;
        queue.push([x[k], y[k]]);
      }
    }
    return true;
  }
  async function bodyText(res) {
    if (!res.body) return { text: "", size: 0, partial: false };
    const reader = res.body.getReader(),
      decoder = new TextDecoder(),
      limit = 1024 * 1024;
    let size = 0,
      text = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) return { text: text + decoder.decode(), size, partial: false };
      if (size + value.length > limit) {
        text += decoder.decode(value.slice(0, limit - size));
        reader.cancel().catch(() => {});
        return { text, size: limit, partial: true };
      }
      text += decoder.decode(value, { stream: true });
      size += value.length;
    }
  }
  window.Lab.register("network", (root, api) => {
    const t = api.tr;
    const $ = (id) => root.querySelector("#net-" + id);
    const node = (tag, text) => {
      const n = document.createElement(tag);
      n.textContent = text;
      return n;
    };
    const data = [null, null],
      versions = [0, 0];
    let page = 0,
      active = null,
      last = null,
      edited = false;
    root.innerHTML = `
 <div class="stack inspect">
 <section class="card stack">
 <div class="row"><h2 data-en="Read a browser recording" data-id="Baca rekaman browser"></h2><button id="net-sample" data-en="Try a sample pair" data-id="Coba dua contoh"></button><button id="net-reset" data-en="Clear recordings" data-id="Hapus rekaman"></button></div>
 <p class="muted" data-en="In your browser’s Network panel, reload the page and export a sanitized HAR. Open one file here or add a second capture from the same page. Files stay in this tab. Limit 24 MiB and 20,000 entries each." data-id="Buka panel Network di browser, muat ulang halaman, lalu ekspor HAR yang sudah disanitasi. Buka satu file di sini atau tambahkan rekaman kedua dari halaman yang sama. File tetap di tab ini. Batas tiap file 24 MiB dan 20.000 entri."></p>
 <div class="grid">
 <label><span data-en="First capture" data-id="Rekaman pertama"></span><span class="ix-picker"><span data-en="Open HAR" data-id="Buka HAR"></span><input id="net-first" type="file" accept=".har,.json"></span><small id="net-a"></small></label>
 <label><span data-en="Second capture (optional)" data-id="Rekaman kedua (opsional)"></span><span class="ix-picker"><span data-en="Open HAR" data-id="Buka HAR"></span><input id="net-second" type="file" accept=".har,.json"></span><small id="net-b"></small></label>
 </div>
 <div role="status" class="error" id="net-error"></div>
 <div id="net-report" class="stack" hidden>
 <div class="table-wrap"><table><thead id="net-totals-head"></thead><tbody id="net-totals"></tbody></table></div>
 <p id="net-note"></p>
 <div class="grid">
 <label><span data-en="Find a request" data-id="Cari request"></span><input id="net-filter" type="search" spellcheck="false"></label>
 <label><span data-en="Show" data-id="Tampilkan"></span><select id="net-mode"><option value="time" data-en="Longest total time" data-id="Total waktu terlama"></option><option value="size" data-en="Largest response bodies" data-id="Isi respons terbesar"></option><option value="repeat" data-en="Repeated paths" data-id="Path berulang"></option><option value="failed" data-en="Errors or missing status" data-id="Error atau status tidak ada"></option><option value="changed" data-en="Biggest time increase" data-id="Kenaikan waktu terbesar"></option></select></label></div>
 <div class="table-wrap" tabindex="0"><table><thead id="net-head"></thead><tbody id="net-rows"></tbody></table></div>
 <div class="row"><button id="net-prev" data-en="Previous" data-id="Sebelumnya"></button><small id="net-page"></small><button id="net-next" data-en="Next" data-id="Berikutnya"></button></div>
 <p class="muted" data-en="Rows group requests by method, origin and path. Query strings and fragments are removed, so repeats may be intentional. Times are sums and may overlap. Window spans the earliest start to the last finish with valid clocks. Sizes use HAR bodySize and content.size. Missing data stays unknown. Errors include HTTP 4xx, 5xx and missing or invalid status." data-id="Baris dikelompokkan menurut metode, origin, dan path. Parameter kueri dan fragmen dihapus, jadi pengulangan bisa disengaja. Durasi dijumlahkan dan bisa tumpang tindih. Rentang memakai awal dan akhir terluar dengan waktu valid. Ukuran memakai bodySize dan content.size di HAR. Data yang tidak ada tidak dihitung. Error mencakup HTTP 4xx, 5xx, serta status kosong atau tidak valid."></p>
 <label class="row"><input id="net-mask" type="checkbox" checked><span data-en="Replace paths and hosts in exported text" data-id="Ganti path dan host di teks ekspor"></span></label>
 <label for="net-preview" data-en="Review the current page before sharing" data-id="Periksa halaman ini sebelum dibagikan"></label>
 <textarea rows="5" id="net-preview" spellcheck="false"></textarea>
 <div class="row"><button id="net-copy" data-en="Copy summary" data-id="Salin ringkasan"></button><button id="net-save" data-en="Save report" data-id="Simpan laporan"></button></div>
 </div>
 </section>
 <section class="card stack">
 <h2 data-en="Test one request" data-id="Uji satu request"></h2>
 <p class="muted" data-en="Use an endpoint you control or have permission to test. Click Send to contact the URL directly. The browser omits cookies and does not follow redirects. CORS, mixed content and local network rules apply. Leave credentials out of URLs and bodies." data-id="Gunakan endpoint milik Anda atau yang boleh Anda uji. Kirim akan menghubungi URL secara langsung. Browser tidak menyertakan cookie atau mengikuti redirect. Aturan CORS, konten campuran, dan jaringan lokal berlaku. Hindari kredensial di URL dan isi request."></p>
 <div class="ix-request"><label><span data-en="Method" data-id="Metode"></span><select id="net-method"><option>GET</option><option>HEAD</option><option>POST</option></select></label>
 <label>URL<input id="net-url" type="url" placeholder="https://api.example.com/status" autocomplete="off" spellcheck="false"></label></div>
 <label id="net-payload" hidden><span data-en="JSON body. POST can change data on the server." data-id="Isi JSON. POST bisa mengubah data di server."></span><textarea rows="4" spellcheck="false" id="net-body">{}</textarea></label>
 <details id="net-checks"><summary data-en="Check a status or JSON value" data-id="Periksa status atau nilai JSON"></summary>
 <div class="stack">
 <label><span data-en="Expected HTTP status (default 2xx)" data-id="Status HTTP yang diharapkan (default 2xx)"></span><input id="net-status" type="number" min="100" max="599" placeholder="200"></label>
 <label><span data-en="JSON Pointer (blank means the whole response)" data-id="JSON Pointer (kosong berarti seluruh respons)"></span><input id="net-pointer" placeholder="/items/0/available" spellcheck="false"></label>
 <label><span data-en="Expected JSON value, including quotes for strings. Leave both fields empty to skip JSON checks." data-id="Nilai JSON yang diharapkan. Gunakan tanda kutip untuk string. Kosongkan kedua kolom untuk melewati pemeriksaan JSON."></span><input id="net-expected" placeholder='true' spellcheck="false"></label>
 </div></details>
 <div class="row"><button class="primary" id="net-send" data-en="Send" data-id="Kirim"></button><button id="net-stop" disabled data-en="Cancel" data-id="Batal"></button><button id="net-clear" data-en="Clear request" data-id="Kosongkan request"></button></div>
 <div role="status" id="net-message"></div>
 <div class="stack" id="net-response" hidden><h3 id="net-result"></h3><p id="net-meta"></p><pre id="net-text"></pre>
 <small class="muted" data-en="Time includes waiting for the browser and reading up to 1 MiB of decoded data. The text preview stops at 12,000 characters. Nothing from this response is saved to history." data-id="Waktu mencakup proses di browser dan pembacaan maksimal 1 MiB data hasil dekode. Pratinjau dibatasi 12.000 karakter. Respons tidak disimpan ke riwayat."></small>
 </div></section></div>`;
    const trRow = (tag, items) => {
      const row = document.createElement("tr");
      for (const value of items) row.append(node(tag, value));
      return row;
    };
    const labels = () => [t("First", "Pertama"), t("Second", "Kedua")];
    const partial = (text, n, total) =>
      n < total ? text + " (" + n + "/" + total + ")" : text;
    const metrics = () => [
      [t("Requests", "Request"), (r) => r.requests],
      [
        t("Window", "Rentang"),
        (r) => partial(ms(r.elapsed), r.clocks, r.requests),
      ],
      [t("Errors", "Error"), (r) => r.failed],
      [t("Repeated calls", "Panggilan berulang"), (r) => r.repeats],
      [
        t("Body bytes", "Ukuran isi"),
        (r) => partial(bytes(r.body), r.known, r.requests),
      ],
      [
        t("Decoded", "Hasil dekode"),
        (r) => partial(bytes(r.decoded), r.knownDecoded, r.requests),
      ],
      [t("Skipped entries", "Entri dilewati"), (r) => r.skipped],
    ];
    function table() {
      const indices = [0, 1].filter((i) => data[i]);
      $("report").hidden = !indices.length;
      for (const i of [0, 1])
        $(i ? "b" : "a").textContent = data[i]?.sample
          ? t("Simulated capture", "Rekaman simulasi")
          : data[i]?.name || "";
      edited = false;
      $("preview").value = "";
      $("rows").replaceChildren();
      $("note").textContent = "";
      if (!indices.length) return;
      const names = labels(),
        both = indices.length === 2,
        captures = indices.map((i) => data[i].report);
      const totals = metrics().map(([name, fmt]) => [
        name,
        ...indices.map((i) => fmt(data[i].report)),
      ]);
      const head = ["", ...indices.map((i) => names[i])];
      $("totals-head").replaceChildren(trRow("th", head));
      $("totals").replaceChildren(...totals.map((r) => trRow("td", r)));
      const groups = new Map();
      for (const i of indices)
        for (const [key, g] of data[i].report.groups) {
          if (!groups.has(key))
            groups.set(key, { key, id: groups.size + 1, pair: [null, null] });
          groups.get(key).pair[i] = g;
        }
      const mode = $("mode").value,
        q = $("filter").value.toLowerCase().trim();
      const diff = (row) =>
        row.pair.every((g) => g && g.timed === g.hits)
          ? row.pair[1].time - row.pair[0].time
          : null;
      const score = (row) =>
        mode === "changed"
          ? diff(row)
          : Math.max(
              ...row.pair.map(
                (g) =>
                  g?.[
                    {
                      time: "time",
                      size: "body",
                      failed: "failed",
                      repeat: "hits",
                    }[mode]
                  ] ?? -1,
              ),
            );
      const sorted = [...groups.values()]
        .filter(
          (row) =>
            row.key.toLowerCase().includes(q) &&
            (mode === "repeat"
              ? score(row) > 1
              : mode === "failed"
                ? score(row) > 0
                : mode === "changed"
                  ? diff(row) > 0
                  : true),
        )
        .sort((a, b) => score(b) - score(a));
      const per = 20;
      page = Math.min(page, Math.max(0, Math.ceil(sorted.length / per) - 1));
      const slice = sorted.slice(page * per, page * per + per);
      const maxTime = sorted.reduce(
        (n, r) => Math.max(n, ...r.pair.map((g) => g?.time || 0)),
        0,
      );
      $("prev").disabled = page === 0;
      $("next").disabled = (page + 1) * per >= sorted.length;
      $("page").textContent =
        (slice.length ? page * per + 1 : 0) +
        "–" +
        (page * per + slice.length) +
        " / " +
        sorted.length;
      const cols = [
        t("Request", "Request"),
        t("Run", "Sesi"),
        t("Calls", "Jumlah"),
        t("Total time", "Total waktu"),
        t("Max wait", "Tunggu terlama"),
        t("Body", "Isi"),
        t("Decoded", "Dekode"),
        "HTTP",
        ...(both ? [t("Time change", "Selisih waktu")] : []),
      ];
      $("head").replaceChildren(trRow("th", cols));
      const note = captures.some((r) => r.failed)
        ? t(
            "Check failed calls before comparing speed.",
            "Periksa panggilan yang gagal sebelum membandingkan kecepatan.",
          )
        : captures.some((r) => r.repeats)
          ? t(
              "Look for repeated requests with the same input before adding a cache.",
              "Cari request berulang dengan input yang sama sebelum menambahkan cache.",
            )
          : t(
              "Compare captures under the same cache and network conditions.",
              "Bandingkan rekaman dengan kondisi cache dan jaringan yang sama.",
            );
      $("note").textContent =
        note +
        (mode === "changed"
          ? t(
              " Only matching paths with complete timings are included.",
              " Hanya path yang cocok dan waktunya lengkap ditampilkan.",
            )
          : "");
      const report = [
        t("SpanPic · browser requests", "SpanPic · request browser"),
        ...(data.filter(Boolean).some((d) => d.sample)
          ? [t("Includes simulated data.", "Termasuk data simulasi.")]
          : []),
        [...head].join(" / "),
        ...totals.map((r) => r.join(" / ")),
        note,
        $("page").textContent,
        cols.join(" | "),
      ];
      for (const row of slice) {
        for (const i of indices) {
          const g = row.pair[i];
          if (!g) continue;
          const delta = diff(row);
          const fields = [
            names[i],
            g.hits,
            partial(ms(g.time), g.timed, g.hits),
            ms(g.wait),
            partial(bytes(g.body), g.measured, g.hits),
            partial(bytes(g.decoded), g.decodedCount, g.hits),
            [...g.status].join(", "),
            ...(both
              ? [i && delta !== null ? (delta > 0 ? "+" : "") + ms(delta) : "—"]
              : []),
          ];
          const tr = trRow("td", [g.key, ...fields]);
          if (g.type) tr.firstChild.append(node("small", g.type));
          if (g.time && maxTime) {
            const bar = node("span", "");
            bar.className = "ix-bar ix-run-" + i;
            bar.setAttribute("aria-hidden", "true");
            bar.style.width = (100 * g.time) / maxTime + "%";
            tr.children[3].append(bar);
          }
          if (g.failed) tr.className = "ix-failed";
          $("rows").append(tr);
          const label = $("mask").checked
            ? t("Path ", "Path ") + row.id
            : g.key;
          report.push([label, ...fields].join(" | "));
        }
      }
      $("preview").value = report.join("\n");
    }
    function clearFiles() {
      for (let i = 0; i < 2; i++) {
        versions[i]++;
        data[i] = null;
      }
      $("first").value =
        $("second").value =
        $("filter").value =
        $("error").textContent =
          "";
      $("mode").value = "time";
      $("mask").checked = true;
      page = 0;
      table();
    }
    $("reset").onclick = clearFiles;
    $("sample").onclick = () => {
      if (
        data.some(Boolean) &&
        !confirm(
          t(
            "Replace these captures with the example?",
            "Ganti rekaman dengan contoh?",
          ),
        )
      )
        return;
      clearFiles();
      for (let i = 0; i < 2; i++)
        data[i] = { sample: true, report: sample(i === 1) };
      table();
    };
    for (const i of [0, 1]) {
      const input = $(i ? "second" : "first");
      input.onchange = async () => {
        const f = input.files[0];
        if (!f) return;
        input.value = "";
        const version = ++versions[i];
        data[i] = null;
        page = 0;
        $("error").textContent = "";
        table();
        try {
          if (f.size > 24 * 1024 * 1024) throw Error();
          const har = JSON.parse(await f.text());
          if (version !== versions[i]) return;
          const entries = har?.log?.entries;
          if (
            !Array.isArray(entries) ||
            !entries.length ||
            entries.length > 20000
          )
            throw Error();
          const report = aggregate(entries);
          if (!report.requests) throw Error();
          data[i] = { name: f.name, report };
          table();
          api.record(
            "network",
            t("Browser recording", "Rekaman browser"),
            report.requests + " " + t("requests", "request"),
          );
        } catch {
          if (version === versions[i])
            $("error").textContent = t(
              "Choose a HAR with HTTP requests, up to 24 MiB and 20,000 entries.",
              "Pilih HAR berisi request HTTP, maksimal 24 MiB dan 20.000 entri.",
            );
        }
      };
    }
    $("filter").oninput = $("mode").onchange = () => {
      page = 0;
      table();
    };
    $("mask").onchange = table;
    $("prev").onclick = () => {
      page--;
      table();
    };
    $("next").onclick = () => {
      page++;
      table();
    };
    $("copy").onclick = () => api.copy($("preview").value);
    $("save").onclick = () =>
      api.download("spanpic-network.txt", $("preview").value);
    function resetResponse() {
      last = null;
      $("response").hidden = true;
      $("text").textContent =
        $("result").textContent =
        $("meta").textContent =
        $("message").textContent =
          "";
    }
    function response() {
      if (!last) return;
      const {
        status,
        expected,
        passed,
        jsonState,
        size,
        partial,
        elapsed,
        text,
        kind,
      } = last;
      $("response").hidden = false;
      $("result").textContent =
        (passed ? t("Passed", "Lulus") : t("Failed", "Gagal")) +
        " · HTTP " +
        status +
        " · " +
        ms(elapsed);
      $("result").className = passed ? "" : "error";
      const checks = {
        match: t("JSON matched", "JSON cocok"),
        different: t("Different JSON value", "Nilai JSON berbeda"),
        missing: t("JSON path missing", "Path JSON tidak ada"),
        invalid: t(
          "Response is not valid JSON",
          "Respons bukan JSON yang valid",
        ),
        partial: t(
          "Body too large for a JSON check",
          "Isi terlalu besar untuk diuji sebagai JSON",
        ),
      };
      $("meta").textContent = [
        t("Expected HTTP ", "Harapan HTTP ") + (expected ?? "2xx"),
        checks[jsonState],
        kind,
        bytes(size) + (partial ? "+" : ""),
      ]
        .filter(Boolean)
        .join(" · ");
      $("text").textContent =
        text || t("Empty response body", "Respons kosong");
    }
    function lock(on) {
      for (const id of [
        "method",
        "url",
        "body",
        "status",
        "pointer",
        "expected",
        "send",
        "clear",
      ])
        $(id).disabled = on;
      $("stop").disabled = !on;
    }
    $("method").onchange = () => {
      $("payload").hidden = $("method").value !== "POST";
      resetResponse();
    };
    for (const id of ["url", "body", "status", "pointer", "expected"])
      $(id).oninput = resetResponse;
    $("clear").onclick = () => {
      $("url").value =
        $("status").value =
        $("pointer").value =
        $("expected").value =
          "";
      $("body").value = "{}";
      $("method").value = "GET";
      $("method").onchange();
    };
    $("stop").onclick = () => active?.abort();
    $("send").onclick = async () => {
      if (active) return;
      resetResponse();
      const method = $("method").value;
      let timer,
        timedOut = false;
      try {
        let url;
        try {
          url = new URL($("url").value);
        } catch {}
        if (
          !url ||
          !["http:", "https:"].includes(url.protocol) ||
          url.username ||
          url.password
        )
          throw Error(
            t(
              "Use a full HTTP or HTTPS URL without credentials.",
              "Gunakan URL HTTP atau HTTPS lengkap tanpa kredensial.",
            ),
          );
        const expected =
          $("status").value === "" ? null : Number($("status").value);
        if (
          !$("status").validity.valid ||
          (expected !== null &&
            (!Number.isInteger(expected) || expected < 100 || expected > 599))
        )
          throw Error(
            t(
              "Choose an HTTP status from 100 to 599.",
              "Pilih status HTTP dari 100 sampai 599.",
            ),
          );
        const parts = pointerParts($("pointer").value);
        if (!parts)
          throw Error(
            t(
              "Use a pointer such as /items/0/id. Escape ~ as ~0 and / as ~1.",
              "Gunakan pointer seperti /items/0/id. Tulis ~ sebagai ~0 dan / sebagai ~1.",
            ),
          );
        const check = !!(parts.length || $("expected").value.trim());
        let expectedValue;
        if (check)
          try {
            expectedValue = JSON.parse($("expected").value);
          } catch {
            throw Error(
              t(
                "Enter an expected JSON value. Put quotes around strings.",
                "Masukkan nilai JSON yang diharapkan. Apit string dengan tanda kutip.",
              ),
            );
          }
        const options = {
          method,
          mode: "cors",
          credentials: "omit",
          redirect: "error",
          cache: "no-store",
          referrerPolicy: "no-referrer",
        };
        if (method === "POST") {
          options.body = $("body").value;
          if (new Blob([options.body]).size > 1024 * 1024)
            throw Error(
              t(
                "Keep the JSON body below 1 MiB.",
                "Batasi isi JSON hingga 1 MiB.",
              ),
            );
          try {
            JSON.parse(options.body);
          } catch {
            throw Error(
              t(
                "Enter valid JSON for POST.",
                "Masukkan JSON yang valid untuk POST.",
              ),
            );
          }
          options.headers = { "Content-Type": "application/json" };
          if (
            !confirm(
              t("Send this POST to ", "Kirim POST ini ke ") +
                url.origin +
                "? " +
                t("It can change server data.", "Data server bisa berubah."),
            )
          )
            return;
        }
        active = new AbortController();
        options.signal = active.signal;
        lock(true);
        timer = setTimeout(() => {
          timedOut = true;
          active?.abort();
        }, 20000);
        $("message").textContent = t(
          "Waiting for the server…",
          "Menunggu server…",
        );
        const start = performance.now(),
          res = await fetch(url, options),
          body = await bodyText(res),
          elapsed = performance.now() - start;
        let jsonState,
          formatted = body.text;
        if (body.partial) jsonState = check ? "partial" : undefined;
        else {
          try {
            const obj = JSON.parse(body.text);
            if (check) {
              const actual = lookup(obj, parts);
              jsonState =
                actual === undefined
                  ? "missing"
                  : equal(actual, expectedValue)
                    ? "match"
                    : "different";
            }
            if (body.text.length < 12000)
              try {
                formatted = JSON.stringify(obj, null, 2);
              } catch {}
          } catch {
            if (check) jsonState = "invalid";
          }
        }
        last = {
          status: res.status,
          expected,
          passed:
            (expected === null ? res.ok : res.status === expected) &&
            (!check || jsonState === "match"),
          jsonState,
          size: body.size,
          partial: body.partial,
          elapsed,
          kind: (res.headers.get("content-type") || "").split(";")[0],
          text:
            formatted.slice(0, 12000) +
            (formatted.length > 12000 || body.partial ? "\n…" : ""),
        };
        $("message").textContent = "";
        response();
      } catch (e) {
        $("message").textContent = !active
          ? e.message
          : timedOut
            ? t(
                "Stopped waiting after 20 seconds. The server may still have processed the request.",
                "Waktu tunggu 20 detik habis. Server mungkin sudah memproses request.",
              )
            : active.signal.aborted
              ? t(
                  "Stopped waiting. The server may still have processed the request.",
                  "Berhenti menunggu. Server mungkin sudah memproses request.",
                )
              : t(
                  "The browser could not read a response. Check the URL, redirects, CORS and network rules. The server may have received the request.",
                  "Browser tidak bisa membaca respons. Periksa URL, redirect, CORS, dan aturan jaringan. Server mungkin telah menerima request.",
                );
      } finally {
        clearTimeout(timer);
        active = null;
        lock(false);
      }
    };
    $("preview").oninput = () => {
      edited = true;
    };
    let locale;
    function translate() {
      if (locale === api.lang) return;
      const draft = edited ? $("preview").value : null;
      locale = api.lang;
      root
        .querySelectorAll("[data-en]")
        .forEach((n) => (n.textContent = t(n.dataset.en, n.dataset.id)));
      table();
      response();
      if (draft !== null) {
        $("preview").value = draft;
        edited = true;
      }
    }
    translate();
    return translate;
  });
})();
