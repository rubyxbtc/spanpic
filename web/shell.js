"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const get = (key) => {
    try {
      return localStorage.getItem("spanpic." + key);
    } catch {
      return null;
    }
  };
  const set = (key, value) => {
    try {
      localStorage.setItem("spanpic." + key, value);
    } catch {}
  };
  const url = new URL(location.href);
  window.lang =
    (url.searchParams.get("lang") || get("language")) === "id" ? "id" : "en-US";
  window.tr = (en, id) => (window.lang === "id" ? id : en);
  const data = $("data");
  // Opening the unfilled SDK template directly gives an empty file viewer.
  if (data.textContent.trim().startsWith("__"))
    data.textContent = '{"demo":false,"traces":[]}';
  const isDemo = JSON.parse(data.textContent).demo;
  $("landing").hidden = $("start").hidden = !isDemo;
  const originals = new WeakMap();
  function translate() {
    document.documentElement.lang = window.lang;
    $("language").value = window.lang;
    document.title = tr(
      "SpanPic · Review a code change",
      "SpanPic · Periksa perubahan kode",
    );
    for (const attr of ["", "title", "placeholder", "aria-label"]) {
      const key = attr ? "data-id-" + attr : "data-id";
      document.querySelectorAll("[" + key + "]").forEach((el) => {
        if (!originals.has(el)) originals.set(el, {});
        const orig = originals.get(el);
        const node = attr
          ? null
          : Array.from(el.childNodes).find(
              (n) => n.nodeType === 3 && n.textContent.trim(),
            );
        if (!attr && !node) return;
        if (!(key in orig))
          orig[key] = attr ? el.getAttribute(attr) : node.textContent;
        const value = tr(orig[key], el.getAttribute(key));
        if (attr) el.setAttribute(attr, value);
        else node.textContent = value;
      });
    }
    for (const link of document.querySelectorAll(".labLink")) {
      const target = new URL(link.href);
      target.searchParams.set("lang", window.lang);
      link.href = target.href;
    }
    document
      .querySelectorAll(".guide")
      .forEach(
        (a) =>
          (a.href =
            "https://rubyxbtc.github.io/spanpic/docs.html?lang=" + window.lang),
      );
    $("installNote").textContent = "";
    draw();
    themeLabel();
  }
  $("language").onchange = (e) => {
    window.lang = e.target.value;
    set("language", window.lang);
    if (url.searchParams.has("lang")) {
      url.searchParams.set("lang", window.lang);
      try {
        history.replaceState(null, "", url);
      } catch {}
    }
    translate();
    window.dispatchEvent(new Event("languagechange"));
  };
  const dark = get("theme")
    ? get("theme") === "dark"
    : matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.classList.toggle("dark", dark);
  function themeLabel() {
    const dark = document.documentElement.classList.contains("dark");
    const label = dark
      ? tr("Use light mode", "Pakai mode terang")
      : tr("Use dark mode", "Pakai mode gelap");
    $("theme").title = label;
    $("theme").setAttribute("aria-label", label);
  }
  $("theme").onclick = () => {
    set(
      "theme",
      document.documentElement.classList.toggle("dark") ? "dark" : "light",
    );
    themeLabel();
  };
  function draw() {
    const start = Number($("delay").value),
      finish = Math.max(590, start + 360),
      saved = 950 - finish;
    $("when").textContent = start + " ms";
    $("elapsed").textContent = finish + 90 + " ms";
    $("saving").textContent = tr(saved + " ms saved", "Hemat " + saved + " ms");
    $("stockBar").style.left = (100 * start) / 1040 + "%";
    $("responseBar").style.left = (100 * finish) / 1040 + "%";
    $("reason").textContent =
      start <= 230
        ? tr(
            "Orders finish at 590 ms. Moving stock any earlier won’t change when the response can start.",
            "Pesanan selesai pada 590 ms. Memajukan cek stok lagi tidak mempercepat respons.",
          )
        : tr(
            "Stock finishes last. Start it earlier to overlap more of the orders call.",
            "Cek stok selesai paling akhir. Mulai lebih awal agar lebih banyak waktu yang beririsan dengan pengambilan pesanan.",
          );
  }
  $("delay").oninput = draw;
  const commands = {
    py: "python -m pip install https://github.com/rubyxbtc/spanpic/releases/download/v0.4.0/spanpic-0.4.0-py3-none-any.whl\npython -m spanpic demo",
    js: "npm install https://github.com/rubyxbtc/spanpic/releases/download/v0.4.0/spanpic-0.4.0.tgz\nnpx spanpic demo",
  };
  function select(key) {
    for (const k in commands)
      $(k).setAttribute("aria-pressed", String(k === key));
    $("command").textContent = commands[key];
    $("installNote").textContent = "";
  }
  for (const k in commands) $(k).onclick = () => select(k);
  select("py");
  $("install").onclick = async () => {
    try {
      await navigator.clipboard.writeText($("command").textContent);
      $("installNote").textContent = tr("Copied.", "Tersalin.");
    } catch {
      const r = document.createRange();
      r.selectNodeContents($("command"));
      getSelection().removeAllRanges();
      getSelection().addRange(r);
      $("installNote").textContent = tr(
        "Copy the selected commands.",
        "Salin perintah yang dipilih.",
      );
    }
  };
  function example(before, after) {
    window.SpanPicViewer.compare(before, after);
    $("report").scrollIntoView();
  }
  $("searchDemo").onclick = () => example(0, 1);
  $("aiDemo").onclick = () => example(5, 6);
  $("customDemo").onclick = () => window.SpanPicViewer.openBuilder();
  translate();
  window.addEventListener("DOMContentLoaded", () => {
    if (isDemo && url.searchParams.get("example") === "ai") example(5, 6);
  });
})();
