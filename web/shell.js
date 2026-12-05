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
  for (const id of ["landing", "installLink", "resourcesForDemo"])
    $(id).hidden = !isDemo;
  $("reportHeading").hidden = isDemo;
  $("report").tabIndex = -1;
  const publicSite = "https://rubyxbtc.github.io/spanpic/";
  // The bundled index has sibling tools. A single exported report is portable.
  const bundled =
    isDemo &&
    (url.pathname.endsWith("/") || url.pathname.endsWith("/index.html"));
  const base = bundled ? url : publicSite;
  const originals = new WeakMap();
  function translate() {
    document.documentElement.lang = window.lang;
    $("language").value = window.lang;
    document.title = tr(
      "SpanPic · Compare request traces locally",
      "SpanPic · Bandingkan trace permintaan secara lokal",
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
    for (const link of document.querySelectorAll(".labLink, .guide")) {
      const target = new URL(
        link.classList.contains("guide") ? "docs.html" : "lab.html",
        base,
      );
      target.hash = link.hash;
      target.searchParams.set("lang", window.lang);
      link.href = target.href;
      if (!bundled) {
        let hint = link.querySelector(".onlineHint");
        if (!hint) {
          hint = document.createElement("span");
          hint.className = "onlineHint";
          link.append(hint);
        }
        hint.textContent = tr(" (online)", " (daring)");
      }
    }
    if (isDemo && window.SpanPicViewer?.regressionStats) drawSample();
    $("installNote").textContent = "";
    draw();
    themeLabel();
  }
  $("language").onchange = (e) => {
    window.lang = e.target.value;
    set("language", window.lang);
    const current = new URL(location.href);
    current.searchParams.set("lang", window.lang);
    try {
      history.replaceState(null, "", current);
    } catch {}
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
    $("delay").setAttribute(
      "aria-valuetext",
      tr(
        "Start " +
          start +
          " ms. Response complete at " +
          (finish + 90) +
          " ms.",
        "Mulai pada " +
          start +
          " ms. Respons selesai pada " +
          (finish + 90) +
          " ms.",
      ),
    );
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
  const clone = "git clone --depth 1 https://github.com/rubyxbtc/spanpic.git\n";
  const commands = {
    py: clone + "python -m pip install ./spanpic\npython -m spanpic demo",
    js: clone + "node ./spanpic/sdk/js/cli.cjs demo",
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
  function drawSample() {
    const { before, after, beforeMedian, afterMedian } =
      window.SpanPicViewer.regressionStats();
    $("priorMedian").textContent = beforeMedian + " ms";
    $("laterMedian").textContent = afterMedian + " ms";
    const scale = Math.max(...before, ...after);
    const plot = $("distribution");
    plot.replaceChildren();
    before.forEach((value, index) => {
      const pair = document.createElement("dl");
      pair.className = "trial";
      const label = document.createElement("dt");
      label.textContent = tr("Run ", "Uji ") + (index + 1);
      pair.append(label);
      for (const [group, caption, time] of [
        ["prior", tr("Baseline", "Acuan"), value],
        ["later", tr("Candidate", "Kandidat"), after[index]],
      ]) {
        const bar = document.createElement("dd");
        bar.className = group;
        bar.style.setProperty("--height", (time / scale) * 77 + "%");
        const description = document.createElement("span");
        description.className = "visuallyHidden";
        description.textContent = caption + " ";
        bar.append(description, String(time));
        bar.title = caption + " · " + time + " ms";
        pair.append(bar);
      }
      plot.append(pair);
    });
  }
  function showReport() {
    $("report").focus({ preventScroll: true });
    $("report").scrollIntoView();
  }
  function example(before, after) {
    $("evidence").open = false;
    window.SpanPicViewer.compare(before, after);
    showReport();
  }
  $("searchDemo").onclick = () => example(0, 1);
  $("aiDemo").onclick = () => example(5, 6);
  $("inspectOverlap").onclick = (event) => {
    event.preventDefault();
    example(0, 1);
  };
  $("customDemo").onclick = () => window.SpanPicViewer.openBuilder();
  $("openTraces").onclick = () => {
    $("evidence").open = true;
    $("openBaseline").focus({ preventScroll: true });
    $("evidence").scrollIntoView();
  };
  $("regressionDemo").onclick = () => window.SpanPicViewer.openRegression();
  translate();
  window.addEventListener(
    "spanpicready",
    () => {
      if (!isDemo) return;
      drawSample();
      const selected = url.searchParams.get("example");
      if (selected === "ai") example(5, 6);
      if (selected === "regression") window.SpanPicViewer.openRegression();
    },
    { once: true },
  );
})();
