"""Inspect a local project or turn saved traces into an offline report."""

from __future__ import annotations

import argparse
import json
import os
import queue
import sys
import tempfile
import threading
import webbrowser
from collections.abc import Callable
from pathlib import Path

import spanpic
from spanpic_scan import render_report, scan_project

LANGUAGES = {"en": "English (US)", "id": "Bahasa Indonesia"}
INK = "#162b32"
MUTED = "#465e62"
ACCENT = "#086655"
MINT = "#d9f2e7"
PAPER = "#f5f7f6"


def workbench(lang):
    # Source checkouts and PyInstaller put assets under web/. Wheels install
    # the same directory as spanpic_web beside this module.
    base = Path(__file__).resolve().parent
    for name in ("spanpic_web", "web"):
        page = base / name / "workspace.html"
        if page.is_file():
            return page.as_uri() + "?lang=" + ("id" if lang == "id" else "en-US")
    raise FileNotFoundError(
        "Missing SpanPic workbench. Reinstall the complete package."
    )


def settings_path():
    if sys.platform == "win32":
        base = os.getenv("LOCALAPPDATA") or Path.home() / "AppData" / "Local"
    elif sys.platform == "darwin":
        base = Path.home() / "Library" / "Application Support"
    else:
        base = os.getenv("XDG_CONFIG_HOME") or Path.home() / ".config"
    return Path(base) / "spanpic" / "desktop.json"


def preferences(path):
    try:
        saved = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(saved, dict):
            return {}
        lang = saved.get("lang")
        enabled = saved.get("remember") is True
        paths = saved.get("paths")
        if not isinstance(paths, list) or not enabled:
            paths = []
        return {
            "lang": lang if lang in ("en", "id") else None,
            "remember": enabled,
            "paths": [s for s in paths if isinstance(s, str) and "\0" not in s][:10],
        }
    except (OSError, ValueError, RecursionError):
        return {}


def save_preferences(path, lang, remember, paths):
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    payload = {
        "lang": lang,
        "remember": remember,
        "paths": paths[:10] if remember else [],
    }
    spanpic._save_text(path, json.dumps(payload), replace=True)


def trace_page(paths):
    """Use the same merge rules and limits as the Python viewer."""
    if not paths:
        raise ValueError("Choose at least one trace.")
    runs = spanpic._read_files(paths)
    if not runs:
        raise ValueError("The selected files contain no runs.")
    for run in runs:
        spanpic._validate(run)
    return spanpic._render(runs)


def location(item):
    name = item.get("path") or "—"
    return f"{name}:{item['line']}" if item.get("line") else name


class Desktop:
    def __init__(self, root, config, lang=None, folder=None):
        # Lazy imports keep the CLI and package tests usable without Tk.
        import tkinter as tk
        from tkinter import ttk

        self.tk, self.ttk, self.root, self.config = tk, ttk, root, config
        saved = preferences(config)
        default = "id" if os.environ.get("LANG", "").lower().startswith("id") else "en"
        self.lang = lang or saved.get("lang") or default
        self.recent = saved.get("paths", [])
        self.remember = tk.BooleanVar(value=saved.get("remember", False))
        self.folder = tk.StringVar(value=str(folder.resolve()) if folder else "")
        self.result = None
        self.pending = False
        self.completed: queue.Queue[tuple[Callable, object, Exception | None]] = (
            queue.Queue()
        )
        self.frame: ttk.Frame | None = None
        self.status = tk.StringVar()
        self.detail = tk.StringVar()
        root.title(f"SpanPic   /   {spanpic.__version__}")
        root.geometry("940x670")
        root.minsize(760, 560)
        root.configure(bg=PAPER)
        root.rowconfigure(0, weight=1)
        root.columnconfigure(0, weight=1)
        self.style()
        self.draw()
        root.after(80, self.poll)

    def tr(self, en, id):
        return id if self.lang == "id" else en

    def style(self):
        from tkinter import font

        style = self.ttk.Style(self.root)
        style.theme_use("clam")
        self.family = font.nametofont("TkDefaultFont").actual("family")
        style.configure(".", font=(self.family, 10), foreground=INK, background=PAPER)
        style.configure(
            "TButton",
            padding=(10, 7),
            bordercolor="#bacbc5",
            background="white",
            relief="flat",
        )
        style.map(
            "TButton",
            background=[("active", "#e6eeeb")],
            foreground=[("disabled", "#73817f")],
        )
        style.configure(
            "Main.TButton", background=ACCENT, foreground="white", bordercolor=ACCENT
        )
        style.map(
            "Main.TButton",
            background=[("disabled", "#6b8381"), ("active", "#084b41")],
            foreground=[("disabled", "white")],
        )
        style.configure("Note.TLabel", foreground=MUTED)
        style.configure("Title.TLabel", font=(self.family, 19, "bold"))
        style.configure(
            "Treeview",
            rowheight=max(
                30, font.nametofont("TkDefaultFont").metrics("linespace") + 12
            ),
            background="white",
            fieldbackground="white",
            bordercolor="#cdd9d5",
        )
        style.configure("Treeview.Heading", padding=6, background="#e9efec", anchor="w")
        style.map(
            "Treeview", background=[("selected", MINT)], foreground=[("selected", INK)]
        )

    def draw(self):
        t, tr = self.ttk, self.tr
        if self.frame is not None:
            self.frame.destroy()
        f = self.frame = t.Frame(self.root, padding=(22, 18))
        f.grid(sticky="nsew")
        f.columnconfigure(0, weight=1)
        f.rowconfigure(5, weight=1)
        header = t.Frame(f)
        header.grid(row=0, column=0, sticky="ew")
        logo = self.tk.Canvas(header, width=36, height=36, bg=INK, highlightthickness=0)
        logo.pack(side="left")
        for x, y, end, color in [
            (9, 10, 27, "#7ae6bd"),
            (9, 18, 18, "#7ae6bd"),
            (25, 18, 26, "#ffb681"),
            (9, 26, 10, "#ffb681"),
            (18, 26, 27, "#7ae6bd"),
        ]:
            logo.create_line(x, y, end, y, fill=color, width=4, capstyle="round")
        t.Label(header, text="SpanPic", font=(self.family, 15, "bold")).pack(
            side="left", padx=9
        )
        selector = t.Combobox(
            header, values=list(LANGUAGES.values()), state="readonly", width=17
        )
        selector.set(LANGUAGES[self.lang])
        selector.pack(side="right")
        selector.bind(
            "<<ComboboxSelected>>", lambda _: self.change_language(selector.get())
        )
        self.selector = selector
        t.Button(
            header,
            text=tr("Browser tools ↗", "Alat web ↗"),
            command=self.open_workbench,
        ).pack(side="right", padx=(6, 12))
        self.trace_button = t.Button(
            header, text=tr("Open traces…", "Buka trace…"), command=self.traces
        )
        self.trace_button.pack(side="right")
        t.Label(
            f, text=tr("Inspect a project", "Periksa proyek"), style="Title.TLabel"
        ).grid(row=1, column=0, sticky="w", pady=(20, 3))
        t.Label(
            f,
            text=tr(
                "Choose a folder to check its source files. The scan stays on this computer and runs no project code.",
                "Pilih folder untuk memeriksa kode sumber. Pemeriksaan berjalan di komputer ini tanpa menjalankan kode proyek.",
            ),
            style="Note.TLabel",
            wraplength=690,
        ).grid(row=2, column=0, sticky="w", pady=(0, 12))
        row = t.Frame(f)
        row.grid(row=3, column=0, sticky="ew")
        row.columnconfigure(0, weight=1)
        self.path = t.Combobox(row, textvariable=self.folder, values=self.recent)
        self.path.grid(row=0, column=0, sticky="ew", ipady=5)
        self.path.bind("<Return>", lambda _: self.analyze())
        self.path.bind("<<ComboboxSelected>>", lambda _: self.invalidate())
        self.path.bind("<KeyRelease>", lambda _: self.check_path())
        self.path.bind("<<Paste>>", lambda _: self.root.after_idle(self.check_path))
        self.choose = t.Button(
            row, text=tr("Browse…", "Pilih folder…"), command=self.browse
        )
        self.choose.grid(row=0, column=1, padx=8)
        self.analyze_button = t.Button(
            row,
            text=tr("Analyze", "Periksa"),
            style="Main.TButton",
            command=self.analyze,
        )
        self.analyze_button.grid(row=0, column=2)
        t.Label(f, textvariable=self.status, wraplength=690).grid(
            row=4, column=0, sticky="w", pady=(14, 9)
        )
        body = t.Frame(f)
        body.grid(row=5, column=0, sticky="nsew")
        body.rowconfigure(0, weight=1)
        body.columnconfigure(0, weight=1)
        self.tree = t.Treeview(
            body,
            columns=("severity", "title", "path"),
            show="headings",
            selectmode="browse",
            height=7,
        )
        for key, title, width in [
            ("severity", tr("Priority", "Prioritas"), 85),
            ("title", tr("What to check", "Yang perlu diperiksa"), 310),
            ("path", tr("Location", "Lokasi"), 320),
        ]:
            self.tree.heading(key, text=title, anchor="w")
            self.tree.column(key, width=width, minwidth=60, stretch=key != "severity")
        scroll = t.Scrollbar(body, orient="vertical", command=self.tree.yview)
        self.tree.configure(yscrollcommand=scroll.set)
        self.tree.grid(row=0, column=0, sticky="nsew")
        scroll.grid(row=0, column=1, sticky="ns")
        self.tree.bind("<<TreeviewSelect>>", lambda _: self.describe())
        t.Label(
            f,
            textvariable=self.detail,
            wraplength=690,
            justify="left",
            style="Note.TLabel",
        ).grid(row=6, column=0, sticky="w", pady=(10, 10))
        actions = t.Frame(f)
        actions.grid(row=7, column=0, sticky="ew")
        self.preview_button = t.Button(
            actions, text=tr("Review for AI…", "Tinjau untuk AI…"), command=self.preview
        )
        self.preview_button.pack(side="left")
        self.save_button = t.Button(
            actions,
            text=tr("Save HTML report…", "Simpan laporan HTML…"),
            command=self.save_scan,
        )
        self.save_button.pack(side="left", padx=7)
        t.Checkbutton(
            actions,
            text=tr("Remember folders", "Ingat folder"),
            variable=self.remember,
            command=self.history_changed,
        ).pack(side="right")
        if self.result:
            self.display(self.result)
        else:
            self.invalidate()

    def persist(self):
        try:
            save_preferences(self.config, self.lang, self.remember.get(), self.recent)
        except (OSError, ValueError) as exc:
            self.error(exc)

    def history_changed(self):
        if not self.remember.get():
            self.recent.clear()
        elif self.result:
            self.remember_path()
        self.path.configure(values=self.recent)
        self.persist()

    def remember_path(self):
        name = str(self.scanned)
        self.recent = [name] + [p for p in self.recent if p != name][:9]
        self.path.configure(values=self.recent)

    def change_language(self, value):
        self.lang = next(k for k, v in LANGUAGES.items() if v == value)
        self.persist()
        # Re-run only on request so the report never implies a fresh measurement.
        self.result = None
        self.draw()

    def check_path(self):
        if self.result and self.folder.get() != str(self.scanned):
            self.invalidate()

    def invalidate(self):
        self.result = None
        self.tree.delete(*self.tree.get_children())
        self.status.set(self.tr("No scan yet.", "Belum ada hasil pemeriksaan."))
        self.detail.set(
            self.tr(
                "Already have trace data? Open one or more JSON files to save an offline timeline.",
                "Sudah punya data trace? Buka satu atau beberapa file JSON untuk menyimpan timeline offline.",
            )
        )
        self.lock(False)

    def lock(self, busy):
        self.pending = busy
        state = "disabled" if busy else "normal"
        for widget in (self.path, self.choose, self.trace_button, self.analyze_button):
            widget.configure(state=state)
        self.selector.configure(state="disabled" if busy else "readonly")
        for button in (self.preview_button, self.save_button):
            button.configure(state="normal" if self.result and not busy else "disabled")

    def error(self, exc):
        from tkinter import messagebox

        messagebox.showerror("SpanPic", str(exc), parent=self.root)

    def browse(self):
        from tkinter import filedialog

        folder = filedialog.askdirectory(parent=self.root, mustexist=True)
        if folder:
            self.folder.set(folder)
            self.invalidate()

    def background(self, task, finish):
        self.lock(True)
        self.status.set(self.tr("Reading local files…", "Sedang membaca file lokal…"))

        def work():
            try:
                self.completed.put((finish, task(), None))
            except Exception as exc:  # noqa: BLE001 — pass worker failures back to the Tk thread
                self.completed.put((finish, None, exc))

        threading.Thread(target=work, daemon=True).start()

    def poll(self):
        try:
            finish, value, exc = self.completed.get_nowait()
        except queue.Empty:
            pass
        else:
            self.lock(False)
            if exc is not None:
                self.status.set(
                    self.tr(
                        "Could not finish. Check the selected files.",
                        "Proses gagal. Periksa file yang dipilih.",
                    )
                )
                self.error(exc)
            else:
                try:
                    finish(value)
                except (OSError, ValueError) as exc:
                    self.error(exc)
        self.root.after(80, self.poll)

    def analyze(self):
        if self.pending:
            return
        if not self.folder.get():
            self.browse()
            if not self.folder.get():
                return
        try:
            path = Path(self.folder.get()).expanduser().resolve()
            if not path.is_dir():
                raise ValueError(
                    self.tr("Choose an existing folder.", "Pilih folder yang tersedia.")
                )
        except (OSError, ValueError, RuntimeError) as exc:
            self.error(exc)
            return
        self.invalidate()
        self.scanned = path
        self.folder.set(str(path))
        lang = self.lang
        self.background(lambda: scan_project(path, lang=lang), self.display)

    def display(self, result):
        self.result = result
        if self.remember.get():
            self.remember_path()
            self.persist()
        findings = result["findings"]
        languages = ", ".join(list(result["languages"])[:5])
        skipped = result.get("skipped", 0)
        text = self.tr(
            f"{result['files']} files   ·   {len(findings)} findings   ·   {skipped} skipped",
            f"{result['files']} file   ·   {len(findings)} temuan   ·   {skipped} dilewati",
        )
        if result.get("truncated"):
            text += self.tr("   ·   Partial scan", "   ·   Sebagian data")
        self.status.set(text + ("   ·   " + languages if languages else ""))
        for i, item in enumerate(findings):
            level = item.get("severity", "")
            if self.lang == "id":
                level = {"high": "tinggi", "medium": "sedang", "low": "rendah"}.get(
                    level, level
                )
            self.tree.insert(
                "", "end", iid=str(i), values=(level, item["title"], location(item))
            )
        if findings:
            self.tree.selection_set("0")
            self.describe()
        else:
            self.detail.set(
                self.tr(
                    "No matching patterns in the files checked. Run your tests before shipping.",
                    "Tidak ada pola yang cocok di file yang diperiksa. Tetap jalankan tes sebelum merilis.",
                )
            )
        self.lock(False)

    def describe(self):
        selected = self.tree.selection()
        if selected and self.result:
            item = self.result["findings"][int(selected[0])]
            self.detail.set(location(item) + "   ·   " + item["detail"][:330])

    def open_workbench(self):
        try:
            self.open_url(workbench(self.lang))
        except OSError as exc:
            self.error(exc)

    def open_url(self, url):
        try:
            if not webbrowser.open(url):
                raise OSError(
                    self.tr(
                        "Open this address in a browser", "Buka alamat ini di browser"
                    )
                    + "\n"
                    + url
                )
        except (OSError, webbrowser.Error) as exc:
            self.error(exc)

    def write_page(self, html, filename):
        from tkinter import filedialog

        target = filedialog.asksaveasfilename(
            parent=self.root,
            initialfile=filename,
            defaultextension=".html",
            filetypes=[("HTML", "*.html")],
        )
        if not target:
            return
        path = Path(target)
        if path.suffix.lower() != ".html":
            self.error(
                self.tr(
                    "Choose a .html filename.", "Gunakan nama file berakhiran .html."
                )
            )
            return
        try:
            spanpic._save_text(path, html, replace=True)
        except (OSError, ValueError) as exc:
            self.error(exc)
            return
        self.status.set(self.tr("Saved ", "Tersimpan di ") + str(path))
        self.open_url(
            path.resolve().as_uri()
            + "?lang="
            + ("id" if self.lang == "id" else "en-US")
        )

    def save_scan(self):
        if self.result:
            self.write_page(
                render_report(self.result, fmt="html", lang=self.lang),
                "spanpic-scan.html",
            )

    def traces(self):
        from tkinter import filedialog

        paths = filedialog.askopenfilenames(
            parent=self.root,
            filetypes=[
                ("JSON", "*.json *.jsonl *.ndjson"),
                (self.tr("All files", "Semua file"), "*"),
            ],
        )
        if paths:
            self.background(
                lambda: trace_page(paths),
                lambda html: self.write_page(html, "spanpic-traces.html"),
            )

    def preview(self):
        if not self.result:
            return
        tk, t, tr = self.tk, self.ttk, self.tr
        win = tk.Toplevel(self.root)
        win.title(tr("Review before copying", "Periksa sebelum menyalin"))
        win.transient(self.root)
        win.geometry("690x510")
        pane = t.Frame(win, padding=16)
        pane.pack(fill="both", expand=True)
        mask = tk.BooleanVar(value=True)
        t.Label(
            pane,
            text=tr(
                "Edit the summary below. Only the text you copy goes to the clipboard. Check it for private details before sharing.",
                "Sunting ringkasan di bawah. Teks hanya disalin ke papan klip. Periksa informasi pribadi sebelum membagikannya.",
            ),
            wraplength=615,
        ).pack(anchor="w")
        field = tk.Text(
            pane,
            wrap="word",
            width=65,
            height=15,
            padx=12,
            pady=12,
            background="white",
            foreground=INK,
            insertbackground=INK,
        )

        formats = {
            tr("Coding assistant", "Asisten coding"): "ai",
            tr("Bug report", "Laporan bug"): "bug",
            "README": "readme",
            "Markdown": "markdown",
            "SVG badge": "badge",
        }
        output = t.Combobox(pane, state="readonly", values=list(formats))
        output.current(0)
        output.pack(anchor="w", pady=(8, 0))
        output.bind("<<ComboboxSelected>>", lambda _: refresh())

        def refresh():
            field.delete("1.0", "end")
            field.insert(
                "1.0",
                render_report(
                    self.result,
                    fmt=formats[output.get()],
                    lang=self.lang,
                    mask=mask.get(),
                ),
            )

        def copy():
            self.root.clipboard_clear()
            self.root.clipboard_append(field.get("1.0", "end-1c"))
            self.status.set(tr("Copied to the clipboard.", "Disalin ke papan klip."))
            win.destroy()

        t.Checkbutton(
            pane,
            text=tr(
                "Mask names (changing the format or masking resets edits)",
                "Samarkan nama (ganti format atau opsi ini untuk mereset suntingan)",
            ),
            variable=mask,
            command=refresh,
        ).pack(anchor="w", pady=8)
        field.pack(fill="both", expand=True)
        t.Button(
            pane,
            text=tr("Copy summary", "Salin ringkasan"),
            command=copy,
            style="Main.TButton",
        ).pack(anchor="e", pady=(10, 0))
        refresh()
        win.update_idletasks()
        win.grab_set()


def smoke_test(root):
    """Exercise the same worker and template in a packaged build."""
    import time

    with tempfile.TemporaryDirectory() as temp:
        path = Path(temp)
        (path / "example.py").write_text("print(42)\n", encoding="utf-8")
        failures: list[Exception | str] = []

        class SmokeDesktop(Desktop):
            def error(self, exc):
                failures.append(exc)

        window = SmokeDesktop(root, path / "prefs.json", "id", path)
        window.analyze()
        deadline = time.monotonic() + 20
        while window.pending and time.monotonic() < deadline:
            root.update()
            time.sleep(0.02)
        if (
            failures
            or not window.result
            or not window.result["files"]
            or not window.tree.get_children()
        ):
            raise RuntimeError(f"Desktop scan failed: {failures}")
        if "<" not in render_report(window.result, fmt="html", lang="id"):
            raise RuntimeError("Missing HTML report")
        window.preview()
        root.update()
        if failures:
            raise RuntimeError(str(failures))
        if not workbench("id").startswith("file:"):
            raise RuntimeError("Missing local workbench")
        if "SpanPic" not in spanpic._render(spanpic._demo()):
            raise RuntimeError("Missing trace template")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", nargs="?", type=Path)
    parser.add_argument("--lang", choices=LANGUAGES)
    parser.add_argument("--smoke-test", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args(argv)
    try:
        import tkinter as tk
    except ImportError:
        parser.error(
            "Tk is missing. Install Tk for this Python interpreter or use the desktop download."
        )
    try:
        root = tk.Tk()
    except tk.TclError as exc:
        parser.error(f"A graphical desktop with Tk is required ({exc}).")
    if args.smoke_test:
        try:
            smoke_test(root)
        finally:
            root.destroy()
    else:
        Desktop(root, settings_path(), args.lang, args.folder)
        root.mainloop()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
