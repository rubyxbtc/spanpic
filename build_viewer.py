"""Rebuild the portable Python module, Node template and Pages demo."""

import argparse
import base64
import hashlib
import re
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def read(name):
    return (ROOT / name).read_text(encoding="utf-8")


def render():
    logo = read("logo.svg").strip()
    panel = read("web/panel.html").replace("<!-- EXPORTS -->", read("web/exports.html"))
    css = "\n".join(read(f"web/{n}.css") for n in ("shell", "panel", "exports"))
    script = "\n;\n".join(
        read(f"web/{n}.js") for n in ("shell", "exports", "evidence", "viewer")
    )
    page = read("web/shell.html")
    for key, value in {
        "ICON": base64.b64encode(logo.encode()).decode(),
        "LOGO": logo,
        "CSS": css,
        "PANEL": panel,
        "JS": script,
    }.items():
        if page.count("@@" + key + "@@") != 1:
            raise ValueError(key)
        page = page.replace("@@" + key + "@@", value)
    if (
        page.count("__SPANPIC_DATA__") != 1
        or '"""' in page
        or 'id="exports"' not in page
    ):
        raise ValueError("Check the viewer placeholders and Python string delimiter")
    return page


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    check = parser.parse_args().check

    def emit(name, text):
        if check:
            if read(name) != text:
                raise SystemExit(f"Regenerate {name} with python build_viewer.py")
        else:
            (ROOT / name).write_text(text, encoding="utf-8", newline="\n")

    # A fresh Pages shell can otherwise run an older cached script. Keep the
    # URLs deterministic across releases and strip queries for packaged files.
    asset = re.compile(r'"(logo\.svg|web/[\w.-]+\.(?:css|js))(?:\?v=[a-f0-9]+)?"')

    def versioned(match):
        name = match[1]
        digest = hashlib.sha256(read(name).encode()).hexdigest()[:12]
        return f'"{name}?v={digest}"'

    source_lab = read("lab.html")
    lab = asset.sub(versioned, source_lab)
    if lab != source_lab:
        emit("lab.html", lab)
    icon = base64.b64encode(read("logo.svg").encode()).decode()
    local = (
        asset.sub(r'"\1"', lab)
        .replace('"web/', '"')
        .replace('"logo.svg"', f'"data:image/svg+xml;base64,{icon}"')
    )
    emit("web/workspace.html", local)
    page = render()
    marker = "# Generated report template. Edit web/ and run python build_viewer.py."
    source = read("spanpic.py")
    if marker not in source:
        raise ValueError("Missing report template marker")
    prefix = source.split(marker, 1)[0].rstrip()
    emit(
        "spanpic.py",
        prefix
        + "\n\n\n"
        + marker
        + '\n_PAGE = r"""'
        + page
        + '"""\n\nif __name__ == "__main__":\n    main()\n',
    )
    emit("sdk/js/viewer.html", page)
    app = runpy.run_path(str(ROOT / "spanpic.py"))
    emit("index.html", app["_render"](app["_demo"](), demo=True))


if __name__ == "__main__":
    main()
