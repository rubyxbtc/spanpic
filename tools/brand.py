"""Render the app icon and a chart of the built-in example. Needs Inkscape, DejaVu Sans and Pillow."""

import io
import shutil
import subprocess
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]


def render(svg, width):
    output = subprocess.run(
        [
            "inkscape",
            "--pipe",
            f"--export-width={width}",
            "--export-type=png",
            "--export-filename=-",
        ],
        input=svg.encode(),
        capture_output=True,
        check=True,
    )
    return Image.open(io.BytesIO(output.stdout))


def cover(mark):
    # The same linear scale is used for both groups. Each row is a separate request.
    rows = []
    for y, color, label, times in [
        (120, "#85ebc9", "Before", [98, 99, 100, 101, 102]),
        (355, "#ffae71", "After", [145, 149, 150, 151, 155]),
    ]:
        rows.append(
            f'<text x="640" y="{y}" fill="{color}" font-size="26">{label}</text>'
        )
        rows.append(
            f'<text x="1190" y="{y}" text-anchor="end" font-size="26">{times[2]} ms median</text>'
        )
        for i, value in enumerate(times):
            rows.append(
                f'<rect x="640" y="{y + 34 + i * 27}" width="{value * 3.4}" height="15" rx="3" fill="{color}"/>'
            )
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="640" viewBox="0 0 1280 640">
    <rect width="1280" height="640" fill="#102728"/>
    <g font-family="DejaVu Sans" fill="#f5faf7">
      <g transform="translate(76 93) scale(1.9)">{mark}</g>
      <text x="70" y="312" font-size="111" letter-spacing="-6" font-weight="bold">SpanPic</text>
      <text x="78" y="390" font-size="40">Where did the extra</text>
      <text x="78" y="446" font-size="40">50 ms go?</text>
      <text x="78" y="552" fill="#b8d2cb" font-size="23">Compare request traces locally</text>
      <path d="M585 84v474" stroke="#42615c"/>
      {"".join(rows)}
      <text x="640" y="575" fill="#b8d2cb" font-size="21">Simulated requests · five runs per version</text>
    </g></svg>"""


def main():
    logo = (ROOT / "logo.svg").read_text(encoding="utf-8")
    icon = ROOT / "assets/icon.png"
    icon.parent.mkdir(exist_ok=True)
    render(logo, 256).save(icon, optimize=True)
    shutil.copyfile(icon, ROOT / "integrations/vscode/icon.png")
    render(cover(logo), 1280).convert("RGB").save(
        ROOT / "cover.jpg", quality=95, subsampling=0, optimize=True
    )


if __name__ == "__main__":
    main()
