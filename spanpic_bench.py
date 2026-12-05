"""Time a trusted command on exported Git revisions, away from the current checkout."""

from __future__ import annotations

import argparse
import io
import json
import math
import os
import platform
import re
import shutil
import signal
import statistics
import subprocess
import sys
import tarfile
import tempfile
import time
from html import escape
from pathlib import Path, PurePosixPath
from threading import Event, Timer

COMMANDS = ("bench", "bench-report")
FORMAT = "spanpic.bench.v1"
HASH = re.compile(r"(?:[0-9a-f]{40}|[0-9a-f]{64})")
MAX_REVISIONS = 100


def git(*args, stdout=subprocess.PIPE):
    proc = subprocess.run(
        ["git", *args], stdout=stdout, stderr=subprocess.PIPE, check=False
    )
    if proc.returncode:
        raise ValueError(proc.stderr.decode(errors="replace").strip() or "Git failed")
    return proc.stdout


def commit(ref):
    value = (
        git("rev-parse", "--verify", "--end-of-options", ref + "^{commit}")
        .decode()
        .strip()
    )
    if not HASH.fullmatch(value):
        raise ValueError("Expected one commit")
    return value


def revisions(start, end, history):
    first, last = commit(start), commit(end)
    if first == last:
        raise ValueError("Choose two different commits")
    if not history:
        return [first, last]
    chain = (
        git("rev-list", "--first-parent", f"--max-count={MAX_REVISIONS}", last)
        .decode()
        .splitlines()
    )
    if first not in chain:
        raise ValueError(
            f"Start must be within the last {MAX_REVISIONS} first-parent commits. Check clone depth."
        )
    return list(reversed(chain[: chain.index(first) + 1]))


def export_tree(rev, folder):
    # git archive writes only tracked snapshot contents, without checkout hooks
    # or a shared .git directory. Materialize regular files only.
    with tempfile.TemporaryFile() as data:
        root = os.fsdecode(git("rev-parse", "--show-toplevel").rstrip(b"\n"))
        git("-C", root, "archive", "--format=tar", rev, stdout=data)
        data.seek(0)
        with tarfile.open(fileobj=data, mode="r:") as archive:
            for entry in archive:
                path = PurePosixPath(entry.name)
                if (
                    path.is_absolute()
                    or ".." in path.parts
                    or "\\" in entry.name
                    or ":" in entry.name
                ):
                    raise ValueError("Unsupported archive path")
                dest = folder.joinpath(*path.parts)
                if not dest.resolve().is_relative_to(folder.resolve()):
                    raise ValueError("Archive path outside work directory")
                if entry.isdir():
                    dest.mkdir(parents=True, exist_ok=True)
                    continue
                if not entry.isfile():
                    raise ValueError(
                        f"Unsupported archive member (links are excluded): {entry.name}"
                    )
                dest.parent.mkdir(parents=True, exist_ok=True)
                src = archive.extractfile(entry)
                if src is None:
                    raise ValueError("Cannot read the archived file")
                with src, dest.open("xb") as out:
                    shutil.copyfileobj(src, out)
                if entry.mode & 0o111:
                    dest.chmod(0o755)


def run_once(command, cwd, timeout):
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env["PWD"] = str(cwd)
    env["GIT_CEILING_DIRECTORIES"] = str(cwd.parent)
    start = time.perf_counter_ns()
    # Output goes to the terminal, never into the shareable report.
    with subprocess.Popen(
        command,
        cwd=cwd,
        env=env,
        stdin=subprocess.DEVNULL,
        stdout=2,
        start_new_session=os.name == "posix",
    ) as child:
        try:
            # wait(timeout=...) can use a coarse polling loop on POSIX. A watchdog
            # is useful for long-running commands but polling biases short trials.
            timed_out = Event()

            def stop():
                if child.poll() is None:
                    timed_out.set()
                    kill(child)

            timer = Timer(timeout, stop)
            timer.daemon = True
            timer.start()
            try:
                status = child.wait()
                elapsed = (time.perf_counter_ns() - start) / 1e6
            finally:
                timer.cancel()
                timer.join()
            return {"ms": elapsed, "exit": status, "timeout": timed_out.is_set()}
        except BaseException:
            kill(child)
            raise


def kill(child):
    try:
        if os.name == "posix":
            os.killpg(child.pid, signal.SIGKILL)
        else:
            child.kill()
    except ProcessLookupError:
        pass


def number(v):
    if type(v) not in (int, float) or not 0 <= v <= 1e12:
        raise ValueError("Expected a finite non-negative measurement")
    return v


def summarize(data):
    """Recompute every claim from raw samples, including failed trials."""
    if not isinstance(data, dict) or data.get("format") != FORMAT:
        raise ValueError("Expected SpanPic bench JSON")
    series = data["series"]
    if not isinstance(series, list) or not 2 <= len(series) <= MAX_REVISIONS:
        raise ValueError("Invalid number of revisions")
    budget = data.get("max_slowdown")
    if budget is not None:
        number(budget)
    result = []
    baseline = None
    for index, item in enumerate(series):
        sha = item["commit"]
        if not HASH.fullmatch(sha):
            raise ValueError("Invalid commit hash")
        samples = item["samples"]
        if not isinstance(samples, list) or not 1 <= len(samples) <= 1000:
            raise ValueError("Expected 1 to 1000 trials")
        ok = []
        for s in samples:
            ms = number(s["ms"])
            if type(s["exit"]) is not int or type(s["timeout"]) is not bool:
                raise ValueError("Invalid sample status")
            if s["exit"] == 0 and not s["timeout"]:
                ok.append(ms)
        ok.sort()
        median = statistics.median(ok) if ok else None
        failed = len(samples) - len(ok)
        if index == 0 and not failed:
            baseline = median
        change = None
        over = False
        if not failed and baseline is not None and median is not None:
            if baseline > 0:
                ratio = (median - baseline) * 100 / baseline
                if math.isfinite(ratio):
                    change = ratio
            if budget is not None:
                limit = baseline * (1 + budget / 100)
                over = median > limit and not math.isclose(median, limit, rel_tol=1e-12)
        result.append(
            {
                "commit": sha,
                "trials": len(samples),
                "failed": failed,
                "median_ms": median,
                "p95_ms": ok[math.ceil(0.95 * len(ok)) - 1] if ok else None,
                "change_percent": change,
                "over_budget": over,
            }
        )
    return result


def measure(args, command, idn):
    series = []
    revs = revisions(args.before, args.after, args.history)
    for i, rev in enumerate(revs, 1):
        print(f"[{i}/{len(revs)}] {rev[:12]}", file=sys.stderr)
        with tempfile.TemporaryDirectory(prefix="spanpic-") as tmp:
            folder = Path(tmp).resolve()
            export_tree(rev, folder)
            for _ in range(args.warmup):
                trial = run_once(command, folder, args.timeout)
                if trial["exit"] or trial["timeout"]:
                    raise ValueError("Pemanasan gagal" if idn else "Warm-up failed")
            samples = [
                run_once(command, folder, args.timeout) for _ in range(args.repeat)
            ]
            series.append({"commit": rev, "samples": samples})
    return {
        "format": FORMAT,
        "series": series,
        "max_slowdown": args.max_slowdown,
        "first_parent": args.history,
        "warmup": args.warmup,
        "timeout_seconds": args.timeout,
        "system": platform.system(),
        "architecture": platform.machine(),
    }


def num(v, idn=False, signed=False):
    if v is None:
        return "—"
    s = f"{v:+.2f}" if signed else f"{v:.2f}"
    return s.replace(".", ",") if idn else s


def overview(data, rows, idn):
    bad = any(r["failed"] for r in rows)
    hit = next((r for r in rows if r["over_budget"]), None)
    limit = data.get("max_slowdown")
    lines = [
        "Waktu proses dalam milidetik. Median dan p95 memakai percobaan yang berhasil."
        if idn
        else "Wall time in milliseconds. Median and p95 use successful trials."
    ]
    if any(r["trials"] - r["failed"] < 20 for r in rows):
        lines.append(
            "Di bawah 20 sampel, p95 adalah nilai terbesar."
            if idn
            else "Below 20 samples, p95 is the largest observation."
        )
    if bad:
        lines.append(
            "Ada proses gagal. Ulangi sebelum mengambil kesimpulan."
            if idn
            else "Some trials failed. Rerun before drawing conclusions."
        )
    if limit is not None:
        lines.append(
            ("Batas perlambatan median" if idn else "Median slowdown budget")
            + f" +{num(limit, idn)}%."
        )
    if hit:
        lines.append(
            (
                "Commit pertama yang terukur melewati batas"
                if idn
                else "First measured commit over budget"
            )
            + f" `{hit['commit'][:12]}`. "
            + (
                "Ulangi pengukuran untuk mengecek dugaan ini."
                if idn
                else "Repeat the measurement to check this lead."
            )
        )
    return " ".join(lines)


def table(rows, idn):
    yield [
        "Commit",
        "n",
        "Gagal" if idn else "Failed",
        "Median",
        "p95",
        "Δ %",
        "Lewat batas" if idn else "Over budget",
    ]
    for r in rows:
        yield [
            r["commit"][:12],
            str(r["trials"]),
            str(r["failed"]),
            num(r["median_ms"], idn),
            num(r["p95_ms"], idn),
            num(r["change_percent"], idn, True),
            "!" if r["over_budget"] else "",
        ]


def markdown(data, rows, idn):
    head, *body = table(rows, idn)
    return (
        "\n".join(
            [
                "## SpanPic · " + ("Waktu per commit" if idn else "Time by commit"),
                "",
                overview(data, rows, idn),
                "",
            ]
            + ["| " + " | ".join(r) + " |" for r in [head, ["---"] * len(head), *body]]
        )
        + "\n"
    )


def html(data, rows, idn):
    title = "Waktu per commit" if idn else "Time by commit"
    high = max(r["median_ms"] or 0 for r in rows) or 1
    head, *body = table(rows, idn)
    cells = ""
    for row, r in zip(body, rows):
        pct = (r["median_ms"] or 0) * 100 / high
        color = "#e9ac77" if r["failed"] or r["over_budget"] else "#6bd6b5"
        cells += (
            "<tr>"
            + "".join(f"<td>{s}</td>" for s in row)
            + f'<td><div style="width:{pct:.3f}%;background:{color}"></div></td></tr>'
        )
    return f'''<!doctype html><html lang="{"id" if idn else "en-US"}"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>{title} · SpanPic</title>
<style>body{{background:#14262d;color:#edf7f5;font:16px/1.6 system-ui;max-width:1040px;margin:5vh auto;padding:20px}}
b{{color:#76dfbe}}section{{overflow:auto}}table{{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}}
td,th{{text-align:right;border-bottom:1px solid #36505a;padding:12px}}td:first-child{{font-family:monospace}}
td:last-child{{min-width:180px}}td div{{height:14px;border-radius:3px}}</style>
<b>SpanPic / Git</b><h1>{title}</h1><p>{escape(overview(data, rows, idn)).replace(chr(96), "")}</p>
<section><table><thead><tr>{"".join("<th>" + x + "</th>" for x in head)}<th>Median (ms)</th></tr></thead><tbody>{cells}</tbody></table></section></html>'''


def badge(rows):
    last = rows[-1]
    label = (
        f"{num(last['median_ms'])} ms"
        if not any(r["failed"] for r in rows)
        else "failed trials"
    )
    color = (
        "#a84826" if any(r["failed"] or r["over_budget"] for r in rows) else "#116859"
    )
    width = max(122, 10 * len(label) + 14)
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{120 + width}" height="26" role="img" aria-label="SpanPic median {label}">
<rect width="100%" height="26" rx="4" fill="#14262d"/><rect x="120" width="{width}" height="26" rx="4" fill="{color}"/>
<g fill="white" font-family="sans-serif" font-size="13" text-anchor="middle"><text x="60" y="18">SpanPic median</text>
<text x="{120 + width / 2}" y="18">{label}</text></g></svg>'''


def card_rows(rows, idn):
    if any(r["failed"] for r in rows):
        raise ValueError("Fix failed trials before exporting a comparison card")
    for r in (rows[0], rows[-1]):
        yield (
            r["commit"][:12] + f"   (n={r['trials']})",
            r["median_ms"],
            num(r["median_ms"], idn) + " ms",
        )


def svg(rows, idn):
    pair = list(card_rows(rows, idn))
    high = max(x[1] for x in pair) or 1
    heading = "Median waktu proses" if idn else "Median wall time"
    items = ""
    for i, (label, ms, value) in enumerate(pair):
        y = 155 + 120 * i
        items += f'<text x="42" y="{y}">{label}</text><text x="918" y="{y}" text-anchor="end">{value}</text><rect x="42" y="{y + 20}" width="{876 * ms / high:.2f}" height="28" rx="6" fill="{("#f5b67f", "#7ae6bd")[i]}"/>'
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 400" width="960" height="400" role="img" aria-label="SpanPic · {heading}"><rect width="960" height="400" rx="20" fill="#14262d"/>
<g fill="#f0faf8" font-family="sans-serif" font-size="25"><text x="42" y="72" font-size="36" font-weight="bold">{heading}</text>{items}<text x="42" y="372" font-size="19">SpanPic  /  Git</text></g></svg>"""


def gif(rows, idn):
    try:
        from PIL import Image, ImageDraw, ImageFont
    except ImportError as exc:
        raise ValueError(
            "GIF export needs Pillow 10.1 or newer. Install it or choose .svg"
        ) from exc
    pair = list(card_rows(rows, idn))
    high = max(x[1] for x in pair) or 1
    try:
        title = ImageFont.load_default(size=34)
        text = ImageFont.load_default(size=24)
    except TypeError as exc:
        raise ValueError("GIF export needs Pillow 10.1 or newer") from exc
    frames = []
    for n in range(21):
        image = Image.new("RGB", (960, 400), "#14262d")
        pen = ImageDraw.Draw(image)
        pen.text(
            (42, 39), "Median waktu proses" if idn else "Median wall time", font=title
        )
        for i, (label, ms, value) in enumerate(pair):
            y = 129 + 120 * i
            pen.text((42, y), label, font=text)
            pen.text((918 - pen.textlength(value, font=text), y), value, font=text)
            width = round(876 * ms / high * min(1, (n + 1) / (10 + i * 10)))
            if width:
                pen.rectangle(
                    (42, y + 46, 41 + width, y + 74), fill=("#f5b67f", "#7ae6bd")[i]
                )
        pen.text((42, 349), "SpanPic  /  Git", font=text)
        frames.append(image)
    out = io.BytesIO()
    frames[0].save(
        out,
        format="GIF",
        save_all=True,
        append_images=frames[1:],
        duration=[60] * 20 + [2800],
        loop=0,
    )
    return out.getvalue()


def render(data, suffix, idn, as_badge=False):
    rows = summarize(data)
    if as_badge and suffix != ".svg":
        raise ValueError("--badge requires an .svg output")
    if suffix == ".json":
        return (json.dumps(data, indent=2, allow_nan=False) + "\n").encode()
    if suffix == ".gif":
        return gif(rows, idn)
    if suffix == ".svg":
        return (badge(rows) if as_badge else svg(rows, idn)).encode()
    if suffix == ".html":
        return html(data, rows, idn).encode()
    if suffix == ".md":
        return markdown(data, rows, idn).encode()
    raise ValueError("Choose .json, .md, .html, .svg or .gif")


def main(argv, lang="en"):
    idn = lang.startswith("id")

    def t(en, id):
        return id if idn else en

    bench = argv[0] == "bench"
    parser = argparse.ArgumentParser(
        prog="spanpic " + argv[0],
        epilog=(
            "spanpic bench HEAD~1 HEAD --repeat 7 -o bench.json -- python job.py"
            if bench
            else "spanpic bench-report bench.json -o trend.html"
        ),
        description=t(
            "Time a trusted command on exported Git commits. This runs code with your permissions. Review every revision first.",
            "Ukur perintah tepercaya pada beberapa commit Git. Kode berjalan dengan izin Anda. Periksa tiap revisi dahulu.",
        )
        if bench
        else t("Render a saved benchmark.", "Buat laporan dari hasil pengukuran."),
    )
    args = list(argv[1:])
    command = []
    if bench:
        if "--" in args:
            pos = args.index("--")
            args, command = args[:pos], args[pos + 1 :]
        parser.add_argument("before")
        parser.add_argument("after", nargs="?", default="HEAD")
        parser.add_argument(
            "--history",
            action="store_true",
            help=t(
                "Measure each first-parent commit",
                "Ukur tiap commit pada jalur induk pertama",
            ),
        )
        parser.add_argument("--repeat", type=int, default=5)
        parser.add_argument("--warmup", type=int, default=1)
        parser.add_argument(
            "--timeout",
            type=float,
            default=120,
            help=t("Seconds per invocation", "Batas detik untuk tiap proses"),
        )
        parser.add_argument(
            "--max-slowdown",
            type=float,
            help=t(
                "Allowed median slowdown vs first commit, in percent",
                "Batas perlambatan median terhadap commit awal dalam persen",
            ),
        )
    else:
        parser.add_argument("file", type=Path)
    parser.add_argument("-o", "--output", type=Path)
    parser.add_argument(
        "--badge",
        action="store_true",
        help=t(
            "Write a README badge instead of a card (.svg)",
            "Buat lencana README (.svg)",
        ),
    )
    parser.add_argument("--force", action="store_true")
    opts = parser.parse_args(args)
    try:
        suffix = opts.output.suffix.lower() if opts.output else ".md"
        if (
            suffix not in (".md", ".json", ".svg", ".html", ".gif")
            or opts.badge
            and suffix != ".svg"
        ):
            raise ValueError(
                "Choose .json, .md, .html, .svg or .gif. A badge needs .svg"
            )
        if opts.output and opts.output.is_symlink():
            raise ValueError("Choose a regular output path")
        if opts.output and opts.output.exists() and not opts.force:
            raise ValueError("Output exists. Choose a new filename or add --force")
        if bench:
            if not command:
                raise ValueError(
                    t(
                        "Supply -- followed by a trusted command",
                        "Tambahkan -- diikuti perintah tepercaya",
                    )
                )
            if (
                not 1 <= opts.repeat <= 1000
                or not 0 <= opts.warmup <= 100
                or not 0 < number(opts.timeout) <= 86400
            ):
                raise ValueError(
                    "Use 1–1000 trials, 0–100 warm-ups and a timeout up to 86400 seconds"
                )
            if opts.max_slowdown is not None:
                number(opts.max_slowdown)
            data = measure(opts, command, idn)
        else:
            data = json.loads(opts.file.read_text(encoding="utf-8"))
        result = render(data, suffix, idn, opts.badge)
        if opts.output:
            with opts.output.open("wb" if opts.force else "xb") as f:
                f.write(result)
            print(opts.output)
        else:
            sys.stdout.write(result.decode())
        return int(any(r["failed"] or r["over_budget"] for r in summarize(data)))
    except (
        OSError,
        ValueError,
        KeyError,
        TypeError,
        OverflowError,
        RecursionError,
        tarfile.TarError,
    ) as exc:
        print("spanpic:", exc, file=sys.stderr)
        return 2
