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
      "What are you working on?",
      "Apa yang ingin diperiksa?",
      "Start with an example or open your own files. You only need an account if a provider you choose requires one.",
      "Coba contoh yang tersedia atau buka file sendiri. Akun hanya diperlukan jika penyedia layanan yang Anda pilih mewajibkannya.",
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
      "Did the change help?",
      "Apa hasil perubahannya?",
      "Compare two test runs. Check failures alongside timing and memory before accepting a patch.",
      "Bandingkan dua hasil pengujian. Periksa kegagalan, waktu, dan memori sebelum menerima perubahan.",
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
      el.select();
      const ok = document.execCommand("copy");
      el.remove();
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
              (r) => r && Object.hasOwn(tools, r.id) && Number.isFinite(r.time),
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
  function external() {
    return [
      [site + "?lang=" + lang + "#report", tr("Trace viewer", "Lihat trace")],
      [site + "docs.html?lang=" + lang, tr("Guide", "Panduan")],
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
  function links() {
    return external()
      .map(([url, label]) => '<a href="' + url + '">' + label + " ↗</a>")
      .join("");
  }
  function home(root) {
    root.innerHTML =
      '<div class="stack"><div class="welcome"><div><h2>' +
      tr("A faster reply, but why?", "Lebih cepat, tapi kenapa?") +
      "</h2><p>" +
      tr(
        "One support request took half the time. Follow the failed lookup, then see what changed on the next run. Both runs are simulated.",
        "Waktu tunggu berkurang separuh. Telusuri pencarian yang gagal, lalu periksa apa yang berubah pada percobaan kedua. Keduanya simulasi.",
      ) +
      '</p><a class="action" href="' +
      site +
      "?lang=" +
      lang +
      '&amp;example=ai">' +
      tr("Explore the trace", "Buka simulasi") +
      ' →</a></div><div class="sample-bars"><div>' +
      tr("First run", "Pertama") +
      "<b>" +
      tr("3.30 s", "3,30 dtk") +
      "</b></div><i></i><div>" +
      tr("Second run", "Kedua") +
      "<b>" +
      tr("1.65 s", "1,65 dtk") +
      '</b></div><i></i></div></div><div class="grid">' +
      ["setup", "review", "code", "network", "usage", "models"]
        .map(
          (id) =>
            '<a class="card tile" href="#' +
            id +
            '"><h2>' +
            icon(tools[id][6]) +
            title(id) +
            '<b>→</b></h2><p class="muted">' +
            lead(id) +
            "</p></a>",
        )
        .join("") +
      "</div></div>";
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
        set("recent", null);
        historyPage(root);
      }
    };
  }
  function setup(root) {
    const command =
      "python -m pip install " +
      gh +
      "/releases/download/v0.4.0/spanpic-0.4.0-py3-none-any.whl\npython -m spanpic scan . -o scan.json";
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
        "With Python 3.10 or later, open your project folder and run these commands in a virtual environment.",
        "Dengan Python 3.10 atau lebih baru, buka folder proyek dan jalankan perintah berikut di lingkungan virtual.",
      ) +
      "</p><pre>" +
      command +
      '</pre><button id="copyInstall">' +
      tr("Copy commands", "Salin perintah") +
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
    $("find").innerHTML = tr("Find a tool", "Cari alat") + " <kbd>Ctrl K</kbd>";
    $("tools").innerHTML = Object.keys(tools).map(nav).join("");
    $("links").innerHTML = links();
    $("crumb").textContent = "SpanPic / " + title(id);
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
          .map(([u, n]) => '<a href="' + u + '">' + n + " ↗</a>")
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
    if (e.key === "Enter") $("matches").querySelector("a")?.click();
  };
  $("matches").onclick = () => $("palette").close();
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      $("find").click();
    }
  });
  window.addEventListener("hashchange", () => {
    draw();
    $("main").focus({ preventScroll: true });
    window.scrollTo(0, 0);
  });
  window.addEventListener("DOMContentLoaded", draw);
})();
