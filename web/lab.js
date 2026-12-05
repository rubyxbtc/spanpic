"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const get = (k) => {
    try {
      return localStorage.getItem("spanpic." + k);
    } catch {
      return null;
    }
  };
  const set = (k, v) => {
    try {
      if (v === null) localStorage.removeItem("spanpic." + k);
      else localStorage.setItem("spanpic." + k, v);
      return true;
    } catch {
      return false;
    }
  };
  const qs = () => new URL(location.href);
  let lang =
      (qs().searchParams.get("lang") || get("language")) === "id"
        ? "id"
        : "en-US",
    advanced = get("advanced") === "1",
    dark = get("theme")
      ? get("theme") === "dark"
      : matchMedia("(prefers-color-scheme:dark)").matches;
  const tr = (a, b) => (lang === "id" ? b : a),
    escape = (s) =>
      String(s).replace(
        /[&<>"']/g,
        (c) =>
          ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
          })[c],
      );
  const gh = "https://github.com/rubyxbtc/spanpic",
    site = "https://rubyxbtc.github.io/spanpic/";
  const tools = {
    home: [
      "Overview",
      "Beranda",
      "Check a change",
      "Periksa perubahan",
      "Start with two sample traces or open one of the tools below with your own data.",
      "Coba dua contoh trace atau pakai data sendiri di salah satu alat di bawah.",
      "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
    ],
    code: [
      "Code & errors",
      "Kode dan error",
      "Inspect a change",
      "Periksa perubahan kode",
      "Paste code, an error or a scan report. Review the relevant lines before copying a question for your coding assistant.",
      "Tempel kode, pesan error, atau laporan pemindaian. Periksa baris terkait sebelum menyalin pertanyaan untuk asisten coding.",
      "M8 6l-6 6 6 6m8-12 6 6-6 6M14 3l-4 18",
    ],
    review: [
      "Verify changes",
      "Uji perubahan",
      "Compare test reports",
      "Bandingkan laporan tes",
      "Open two JSON reports from spanpic test. Both files stay in this tab.",
      "Buka dua laporan JSON dari spanpic test. Kedua file tetap di tab ini.",
      "M3 6h9M3 12h7M3 18h6m4-3 3 3 6-8",
    ],
    network: [
      "Network & API",
      "Jaringan dan API",
      "Inspect a request",
      "Periksa request",
      "Read a browser network export or send a request to an API you have permission to test.",
      "Buka rekaman jaringan dari browser atau kirim request ke API yang boleh Anda uji.",
      "M2 13h5l3-9 4 16 3-7h5",
    ],
    usage: [
      "Tokens & cost",
      "Token dan biaya",
      "Where did the tokens go?",
      "Token terpakai di mana saja?",
      "Read local usage records and check estimates against your budget. Provider invoices may use different rates.",
      "Buka catatan pemakaian lokal dan bandingkan perkiraan biaya dengan anggaran. Tarif tagihan penyedia bisa berbeda.",
      "M4 20V9m7 11V4m7 16v-7",
    ],
    models: [
      "Model comparison",
      "Bandingkan model",
      "Try the same prompt twice",
      "Uji prompt yang sama",
      "Compare answers using your own criteria. Check the destination and possible charges before sending a prompt.",
      "Bandingkan jawaban dengan kriteria sendiri. Periksa tujuan dan kemungkinan biaya sebelum mengirim prompt.",
      "M3 4h18v14H9l-6 4zM12 4v14",
    ],
    history: [
      "Recent work",
      "Riwayat",
      "Recent work on this device",
      "Riwayat di perangkat ini",
      "Keep short summaries in this browser if you need them later.",
      "Simpan ringkasan singkat di browser ini bila diperlukan.",
      "M3 11a9 9 0 1 1 2 7M3 4v7h6m3-4v6l4 2",
    ],
    setup: [
      "Project scanner",
      "Pemindai proyek",
      "Check a project folder",
      "Periksa folder proyek",
      "Use the desktop app or Python CLI to scan a folder on your machine. A scan reads source files without running the project.",
      "Pakai aplikasi desktop atau CLI Python untuk memindai folder di komputer. Pemindaian membaca file tanpa menjalankan proyek.",
      "M2 5h8l2 3h10v12H2z",
    ],
  };
  const title = (id) => tools[id][lang === "id" ? 1 : 0],
    lead = (id) => tools[id][lang === "id" ? 5 : 4];
  const icon = (d) =>
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    d +
    '"/></svg>';
  let timer;
  function toast(text) {
    $("toast").textContent = text;
    $("toast").hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => ($("toast").hidden = true), 4000);
  }
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast(tr("Copied.", "Tersalin."));
      return true;
    } catch {
      const el = document.createElement("textarea");
      el.value = text;
      document.body.append(el);
      const previous = document.activeElement;
      el.select();
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch {
        // The manual copy prompt below also works when clipboard access is blocked.
      } finally {
        el.remove();
        previous?.focus();
      }
      if (!ok) window.prompt(tr("Copy this text", "Salin teks ini"), text);
      else toast(tr("Copied.", "Tersalin."));
      return ok;
    }
  }
  function download(filename, s, mime = "text/plain") {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([s], { type: mime }));
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  function records() {
    try {
      const a = JSON.parse(get("recent"));
      return Array.isArray(a)
        ? a
            .filter(
              (r) =>
                r &&
                typeof r.id === "string" &&
                Object.hasOwn(tools, r.id) &&
                Number.isFinite(r.time) &&
                typeof r.name === "string" &&
                typeof r.summary === "string",
            )
            .slice(0, 25)
        : [];
    } catch {
      return [];
    }
  }
  function record(id, name, summary) {
    if (get("keep") !== "1" || !Object.hasOwn(tools, id)) return;
    const rows = [
      {
        id,
        time: Date.now(),
        name: String(name).slice(0, 120),
        summary: String(summary).slice(0, 280),
      },
      ...records(),
    ].slice(0, 25);
    if (!set("recent", JSON.stringify(rows)))
      toast(
        tr(
          "Could not save in this browser.",
          "Browser gagal menyimpan riwayat.",
        ),
      );
  }
  const api = Object.freeze({
    get lang() {
      return lang;
    },
    get advanced() {
      return advanced;
    },
    tr,
    copy,
    download,
    toast,
    record,
    escape,
  });
  const mounts = new Map(),
    updates = new Map();
  window.Lab = { register: (id, fn) => mounts.set(id, fn) };
  const page = () =>
    Object.hasOwn(tools, location.hash.slice(1))
      ? location.hash.slice(1)
      : "home";
  // The Python package ships the workbench alone. The web ZIP also
  // contains its own viewer and guide, so keep those links relative.
  const standalone = location.pathname.endsWith("/workspace.html");
  const pageLink = (file) => (standalone ? site : "") + file + "?lang=" + lang;
  const comparison = () => pageLink("index.html") + "&example=regression";
  const online = () => (standalone ? tr(" (online)", " (daring)") : "");
  function external() {
    return [
      [comparison(), tr("Compare traces", "Bandingkan trace") + online()],
      [pageLink("docs.html"), tr("Guide", "Panduan") + online()],
      [gh + "/releases/latest", tr("Downloads", "Unduhan")],
    ];
  }
  function nav(id) {
    return (
      '<a href="#' +
      id +
      '" ' +
      (id === page() ? 'aria-current="page"' : "") +
      ">" +
      icon(tools[id][6]) +
      title(id) +
      "</a>"
    );
  }
  function resource([url, label]) {
    const arrow = url.startsWith("https:") ? icon("M6 18L18 6M7 6h11v11") : "";
    return '<a href="' + escape(url) + '">' + label + arrow + "</a>";
  }
  function home(root) {
    const options = [
      [
        "review",
        tr(
          "Compare failures, time and peak memory in two test reports.",
          "Bandingkan kegagalan, durasi, dan memori puncak dari dua laporan tes.",
        ),
      ],
      [
        "setup",
        tr(
          "Scan a folder for duplicate code and complex functions.",
          "Cari kode berulang dan fungsi rumit dalam satu folder.",
        ),
      ],
      [
        "code",
        tr(
          "Inspect a diff or error and prepare a question for a coding assistant.",
          "Periksa perubahan atau error dan susun pertanyaan untuk asisten coding.",
        ),
      ],
      [
        "network",
        tr(
          "Compare two HAR files or send an API request.",
          "Bandingkan dua file HAR atau kirim request ke API.",
        ),
      ],
      [
        "usage",
        tr(
          "Read a usage log and estimate spend at your rates.",
          "Baca log token dan perkirakan biaya sesuai tarif Anda.",
        ),
      ],
      [
        "models",
        tr(
          "Score two answers to the same prompt.",
          "Nilai dua jawaban untuk prompt yang sama.",
        ),
      ],
    ];
    const bar = (label, median, values) =>
      `<div class="sample-row">
        <dt>${label}</dt>
        <dd><strong>${median} ms</strong>
          <span class="sample-track" aria-hidden="true"><i style="width:${median / 1.5}%"></i></span>
          <span class="sample-values">${values} ms</span>
        </dd>
      </div>`;
    root.innerHTML = `
      <section class="welcome" aria-labelledby="caseTitle">
        <div>
          <p class="eyebrow">${tr("Sample traces · 5 runs each", "Contoh trace · 5 pengukuran per versi")}</p>
          <h2 id="caseTitle">${tr("Where did the extra 50 ms go?", "Kenapa durasinya bertambah 50 ms?")}</h2>
          <p>${tr(
            "Median request time rose from 100 to 150 ms. Compare calls in both traces to find where to look first.",
            "Median durasi request naik dari 100 ke 150 ms. Bandingkan tiap operasi untuk melihat bagian mana yang perlu diperiksa.",
          )}</p>
          <a class="action primary" href="${escape(comparison())}">${tr("Compare traces", "Bandingkan trace")}${online()} <span aria-hidden="true">→</span></a>
        </div>
        <figure>
          <figcaption>${tr("Median request time", "Median durasi request")}</figcaption>
          <dl>
            ${bar(tr("Baseline", "Acuan"), 100, "98 · 99 · 100 · 101 · 102")}
            ${bar(tr("Candidate", "Versi baru"), 150, "145 · 149 · 150 · 151 · 155")}
          </dl>
        </figure>
      </section>
      <section class="directory" aria-labelledby="toolTitle">
        <h2 id="toolTitle">${tr("Open a tool", "Pilih alat")}</h2>
        <div>${options
          .map(
            ([id, description]) =>
              `<a class="tile" href="#${id}">
            ${icon(tools[id][6])}
            <div><h3>${title(id)}</h3><p class="muted">${description}</p></div>
            <span aria-hidden="true">→</span>
          </a>`,
          )
          .join("")}</div>
      </section>`;
  }
  function historyPage(root) {
    root.innerHTML =
      '<div class="stack"><div class="card"><label><input id="keep" type="checkbox" ' +
      (get("keep") === "1" ? "checked" : "") +
      "> " +
      tr(
        "Keep up to 25 recent summaries",
        "Simpan hingga 25 ringkasan terakhir",
      ) +
      '</label><p class="muted">' +
      tr(
        "Anyone using this browser profile can read them. Turning this off stops new entries. Clear history to erase previous ones.",
        "Siapa pun yang memakai profil browser ini dapat membacanya. Menonaktifkan opsi ini menghentikan pencatatan baru. Hapus riwayat untuk membersihkan catatan lama.",
      ) +
      '</p><button id="clearRecent">' +
      tr("Clear history", "Hapus riwayat") +
      "</button></div>" +
      (records()
        .map(
          (r) =>
            '<div class="card"><small>' +
            escape(new Date(r.time).toLocaleString(lang)) +
            ' · <a href="#' +
            r.id +
            '">' +
            title(r.id) +
            "</a></small><h2>" +
            escape(r.name) +
            "</h2><p>" +
            escape(r.summary) +
            "</p></div>",
        )
        .join("") ||
        "<p>" + tr("Nothing saved yet.", "Belum ada riwayat.") + "</p>") +
      "</div>";
    $("keep").onchange = (e) => {
      if (!set("keep", e.target.checked ? "1" : "0")) {
        e.target.checked = false;
        toast(tr("Storage unavailable.", "Penyimpanan tidak tersedia."));
      }
    };
    $("clearRecent").onclick = () => {
      if (
        confirm(
          tr(
            "Erase saved summaries in this browser?",
            "Hapus ringkasan di browser ini?",
          ),
        )
      ) {
        if (!set("recent", null)) {
          toast(
            tr(
              "Could not clear history. Check site storage permissions.",
              "Riwayat gagal dihapus. Periksa izin penyimpanan situs.",
            ),
          );
          return;
        }
        historyPage(root);
        $("clearRecent").focus();
      }
    };
  }
  function setup(root) {
    const command = "python -m spanpic scan . -o scan.json";
    root.innerHTML =
      '<div class="stack"><div class="card"><h2>' +
      tr("Choose a folder on desktop", "Pilih folder di aplikasi desktop") +
      "</h2><p>" +
      tr(
        "Download the build for your computer. Open a project folder and run the scan. Check each finding against the source. A static check can miss problems or flag intentional code.",
        "Unduh aplikasi untuk komputer Anda. Pilih folder proyek dan mulai pemindaian. Cocokkan setiap temuan dengan kode sumber. Pemeriksaan statis bisa melewatkan masalah atau menandai kode yang memang disengaja.",
      ) +
      '</p><div class="row"><a class="action primary" href="' +
      gh +
      '/releases/latest">' +
      tr("Get SpanPic", "Unduh SpanPic") +
      '</a><a href="' +
      gh +
      '/blob/main/DESKTOP.md">' +
      tr("Desktop guide", "Panduan desktop") +
      '</a></div></div><div class="card"><h2>' +
      tr("From a terminal", "Lewat terminal") +
      "</h2><p>" +
      tr(
        "Download the Python wheel (.whl) from Releases. In a Python 3.10+ virtual environment, run python -m pip install followed by the path to the wheel. Then run this command in your project folder.",
        "Unduh paket Python (.whl) dari Releases. Di lingkungan virtual Python 3.10+, jalankan python -m pip install diikuti lokasi file .whl. Lalu jalankan perintah ini di folder proyek.",
      ) +
      "</p><pre>" +
      command +
      '</pre><button id="copyInstall">' +
      tr("Copy scan command", "Salin perintah pemindaian") +
      '</button></div><p><a href="#code">' +
      tr(
        "Open scan.json in Code & errors",
        "Buka scan.json di Kode dan error",
      ) +
      '</a> · <a href="' +
      gh +
      '/blob/main/SCAN.md">' +
      tr("Scanner reference", "Panduan pemindai") +
      "</a></p></div>";
    $("copyInstall").onclick = () => copy(command);
  }
  for (const [id, fn] of Object.entries({ home, history: historyPage, setup }))
    mounts.set(id, (root) => {
      fn(root);
      return () => fn(root);
    });
  function draw() {
    const id = page(),
      info = tools[id];
    document.documentElement.lang = lang;
    document.documentElement.classList.toggle("dark", dark);
    document.documentElement.classList.toggle("advanced", advanced);
    $("language").value = lang;
    $("skip").textContent = tr("Skip to content", "Langsung ke konten");
    $("menu").textContent = tr("Browse tools", "Pilih alat");
    $("palette").setAttribute("aria-label", tr("Find a tool", "Cari alat"));
    $("tools").setAttribute("aria-label", tr("Tools", "Alat"));
    $("links").setAttribute("aria-label", tr("Resources", "Tautan"));
    $("query").setAttribute("aria-label", tr("Search tools", "Cari alat"));
    $("close").setAttribute("aria-label", tr("Close", "Tutup"));
    $("advanced").textContent = advanced
      ? tr("Advanced · on", "Lanjutan · aktif")
      : tr("Advanced", "Lanjutan");
    $("advanced").setAttribute("aria-pressed", String(advanced));
    $("theme").title = dark
      ? tr("Light theme", "Mode terang")
      : tr("Dark theme", "Mode gelap");
    $("theme").setAttribute("aria-label", $("theme").title);
    $("theme").innerHTML = icon(
      dark
        ? "M12 3V1m0 22v-2M3 12H1m22 0h-2M5.6 5.6 4.2 4.2m15.6 15.6-1.4-1.4m0-12.8 1.4-1.4M4.2 19.8l1.4-1.4M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0"
        : "M21 14a9 9 0 0 1-11-11 9.5 9.5 0 1 0 11 11Z",
    );
    $("find").innerHTML =
      icon("M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6") +
      tr("Find a tool", "Cari alat") +
      " <kbd>Ctrl K</kbd>";
    $("tools").innerHTML = Object.keys(tools).map(nav).join("");
    $("links").innerHTML = external().map(resource).join("");
    $("crumb").textContent =
      id === "home"
        ? tr("Workbench", "Ruang kerja")
        : tr("Workbench / ", "Ruang kerja / ") + title(id);
    $("heading").textContent = info[lang === "id" ? 3 : 2];
    $("lead").textContent = lead(id);
    document.title = title(id) + " · SpanPic";
    for (const el of $("pages").children) el.hidden = el.id !== "lab-" + id;
    let root = $("lab-" + id);
    if (!root) {
      root = document.createElement("section");
      root.id = "lab-" + id;
      $("pages").append(root);
      if (mounts.has(id)) updates.set(id, mounts.get(id)(root, api));
      else
        root.textContent = tr(
          "This tool did not load. Reload the page.",
          "Alat gagal dimuat. Muat ulang halaman.",
        );
    } else updates.get(id)?.();
  }
  $("skip").onclick = (event) => {
    // The URL fragment selects a tool. Keep it intact when moving focus.
    event.preventDefault();
    $("main").focus();
  };
  $("menu").onclick = () => {
    const expanded = $("menu").getAttribute("aria-expanded") === "true";
    $("menu").setAttribute("aria-expanded", String(!expanded));
  };
  $("navigation").onclick = (event) => {
    const link = event.target.closest("a");
    if (!link || !link.hash || link.hash !== location.hash) return;
    $("menu").setAttribute("aria-expanded", "false");
    $("main").focus();
  };
  $("language").onchange = (e) => {
    lang = e.target.value;
    set("language", lang);
    const u = qs();
    u.searchParams.set("lang", lang);
    try {
      history.replaceState(null, "", u);
    } catch {}
    draw();
  };
  $("advanced").onclick = () => {
    advanced = !advanced;
    set("advanced", advanced ? "1" : "0");
    draw();
  };
  $("theme").onclick = () => {
    dark = !dark;
    set("theme", dark ? "dark" : "light");
    draw();
  };
  function search() {
    const q = $("query").value.toLowerCase().trim();
    $("matches").innerHTML =
      Object.keys(tools)
        .filter((id) =>
          [id, ...tools[id].slice(0, 6)].join(" ").toLowerCase().includes(q),
        )
        .map(nav)
        .join("") +
        external()
          .filter((x) => x.join(" ").toLowerCase().includes(q))
          .map(resource)
          .join("") || tr("No matches.", "Tidak ada hasil.");
  }
  $("find").onclick = () => {
    $("query").value = "";
    $("query").placeholder = tr("Search tools", "Cari alat");
    search();
    $("palette").showModal();
    $("query").focus();
  };
  $("close").onclick = () => $("palette").close();
  $("query").oninput = search;
  $("query").onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing)
      $("matches").querySelector("a")?.click();
    if (e.key === "ArrowDown") {
      e.preventDefault();
      $("matches").querySelector("a")?.focus();
    }
  };
  $("matches").onkeydown = (event) => {
    if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    if (event.key === "ArrowDown") event.target.nextElementSibling?.focus();
    else (event.target.previousElementSibling || $("query")).focus();
  };
  $("matches").onclick = () => $("palette").close();
  document.addEventListener("keydown", (e) => {
    if (
      (e.metaKey || e.ctrlKey) &&
      e.key.toLowerCase() === "k" &&
      !$("palette").open
    ) {
      e.preventDefault();
      $("find").click();
    }
  });
  window.addEventListener("hashchange", () => {
    $("menu").setAttribute("aria-expanded", "false");
    draw();
    $("main").focus({ preventScroll: true });
    window.scrollTo(0, 0);
  });
  window.addEventListener("DOMContentLoaded", draw);
})();
