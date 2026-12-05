"""Build or verify SpanPic's GitHub release files. Use a trusted checkout and artifacts."""

import argparse
import gzip
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import venv
import zipfile
from email.parser import BytesParser
from pathlib import Path

import tomllib

ROOT = Path(__file__).resolve().parents[1]
PY = sys.executable
CHECKSUMS = "SHA256SUMS.txt"


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def run(*args, cwd=ROOT, **kwargs):
    return subprocess.run(args, cwd=cwd, check=True, **kwargs)


def git(*args):
    return run("git", *args, capture_output=True, text=True).stdout.strip()


def versions():
    package = tomllib.loads((ROOT / "pyproject.toml").read_text())["project"]
    version = package["version"]
    require(re.fullmatch(r"\d+\.\d+\.\d+", version), "Expected a stable version")
    require(package["license"] == "MIT", "Check Python SPDX license")
    for folder in ("sdk/js", "integrations/vscode"):
        manifest = json.loads((ROOT / folder / "package.json").read_text())
        require(manifest["version"] == version, f"Version mismatch in {folder}")
        require(manifest["license"] == "MIT", f"Check license in {folder}")
        same_file(ROOT / folder / "LICENSE", ROOT / "LICENSE")
    rust = tomllib.loads((ROOT / "sdk/rust/Cargo.toml").read_text())
    require(rust["package"]["version"] == version, "Version mismatch in Cargo.toml")
    require(rust["package"]["license"] == "MIT", "Check Rust SPDX license")
    lock = tomllib.loads((ROOT / "sdk/rust/Cargo.lock").read_text())
    require(
        [p["version"] for p in lock["package"] if p["name"] == "spanpic"] == [version],
        "Version mismatch in Cargo.lock",
    )
    return version


def same_file(actual, original):
    require(
        actual.read_bytes() == original.read_bytes(), f"Check contents of {actual.name}"
    )


def names(version):
    return {
        "wheel": f"spanpic-{version}-py3-none-any.whl",
        "source": f"spanpic-{version}.tar.gz",
        "node": f"spanpic-{version}.tgz",
        "vscode": f"spanpic-{version}.vsix",
        "agent": f"spanpic-agent-{version}.zip",
        "web": f"spanpic-workbench-{version}.zip",
    }


def checksums(files):
    return "".join(
        f"{hashlib.sha256(path.read_bytes()).hexdigest()}  {path.name}\n"
        for path in sorted(files.values())
    )


def bundle_entries(source):
    web = [
        "LICENSE",
        "index.html",
        "lab.html",
        "docs.html",
        "logo.svg",
        "cover.jpg",
        "assets/icon.png",
        "assets/review.png",
        "web/example.otlp.json",
    ]
    config = tomllib.loads((source / "pyproject.toml").read_text())
    for name in config["tool"]["setuptools"]["package-data"]["spanpic_web"]:
        if name.endswith((".js", ".css")):
            web.append("web/" + name)
    agent = {"spanpic/LICENSE": source / "LICENSE"}
    for name in ("README.md", "SKILL.md", "server.py", "test_server.py"):
        agent["spanpic/" + name] = source / "integrations/agent" / name
    return {"web": {name: source / name for name in web}, "agent": agent}


def write_zip(path, contents):
    with zipfile.ZipFile(path, "w") as archive:
        for name, data in sorted(contents.items()):
            info = zipfile.ZipInfo(name)
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED)


def normalize_sdist(path, epoch):
    # setuptools includes the build directory's timestamps and host user in tar headers.
    temporary = path.with_suffix(".tmp")
    with (
        tarfile.open(path) as src,
        temporary.open("wb") as raw,
        gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=epoch) as stream,
        tarfile.open(fileobj=stream, mode="w") as dest,
    ):
        for item in src:
            require(
                item.isdir() or item.isfile(), f"Unexpected source member {item.name}"
            )
            item.mtime = epoch
            item.uid = item.gid = 0
            item.uname = item.gname = ""
            item.mode = 0o755 if item.isdir() or item.mode & 0o111 else 0o644
            item.pax_headers = {}
            dest.addfile(item, src.extractfile(item) if item.isfile() else None)
    temporary.replace(path)


def build(files, scratch):
    source = scratch / "source"
    source.mkdir()
    # A Git snapshot excludes stray traces, build outputs and installed dependencies.
    snapshot = scratch / "source.tar"
    run("git", "archive", "-o", snapshot, "HEAD")
    with tarfile.open(snapshot) as archive:
        archive.extractall(source, filter="data")
    epoch = int(git("show", "-s", "--format=%ct", "HEAD"))
    output = files["wheel"].parent
    run(PY, "build_viewer.py", "--check", cwd=source)
    run(
        PY,
        "-m",
        "build",
        "--no-isolation",
        "--outdir",
        output,
        cwd=source,
        env=dict(os.environ, SOURCE_DATE_EPOCH=str(epoch)),
    )
    normalize_sdist(files["source"], epoch)
    run("npm", "pack", "--pack-destination", output, cwd=source / "sdk/js")
    vsix = scratch / "extension.vsix"
    run(
        ROOT / "tools/node_modules/.bin/vsce",
        "package",
        "--no-dependencies",
        "--out",
        vsix,
        cwd=source / "integrations/vscode",
    )
    with zipfile.ZipFile(vsix) as archive:
        write_zip(
            files["vscode"], {name: archive.read(name) for name in archive.namelist()}
        )
    for kind, entries in bundle_entries(source).items():
        write_zip(
            files[kind], {name: path.read_bytes() for name, path in entries.items()}
        )
    (output / CHECKSUMS).write_text(checksums(files), encoding="ascii", newline="\n")


def verify(files, version, scratch):
    manifest = files["wheel"].parent / CHECKSUMS
    require(
        manifest.read_text(encoding="ascii") == checksums(files),
        "Release checksum mismatch",
    )
    for kind, entries in bundle_entries(ROOT).items():
        with zipfile.ZipFile(files[kind]) as archive:
            require(
                sorted(archive.namelist()) == sorted(entries),
                f"Unexpected {kind} files",
            )
            for name, path in entries.items():
                require(
                    archive.read(name) == path.read_bytes(), f"Stale {kind} file {name}"
                )
            archive.extractall(scratch / kind)

    run(PY, "-m", "twine", "check", files["wheel"], files["source"])
    info = f"spanpic-{version}.dist-info"
    config = tomllib.loads((ROOT / "pyproject.toml").read_text())["tool"]["setuptools"]
    expected = {name + ".py": name + ".py" for name in config["py-modules"]}
    expected[info + "/licenses/LICENSE"] = "LICENSE"
    for name in ["__init__.py", *config["package-data"]["spanpic_web"]]:
        expected["spanpic_web/" + name] = "web/" + name
    with zipfile.ZipFile(files["wheel"]) as archive:
        metadata = BytesParser().parsebytes(archive.read(info + "/METADATA"))
        require(metadata["License-Expression"] == "MIT", "Check wheel license")
        for member, path in expected.items():
            require(
                archive.read(member) == (ROOT / path).read_bytes(),
                f"Stale wheel file {path}",
            )
    with tarfile.open(files["source"]) as archive:
        archive.extractall(scratch, filter="data")
    source = scratch / f"spanpic-{version}"
    for path in (
        "LICENSE",
        "logo.svg",
        "assets/icon.png",
        "assets/review.png",
        "tools/brand.py",
        "tools/release.py",
        "tools/package-lock.json",
        "tools/package.json",
    ):
        same_file(source / path, ROOT / path)
    run(PY, "build_viewer.py", "--check", cwd=source)

    env = scratch / "env"
    venv.EnvBuilder(with_pip=True).create(env)
    python = env / "bin/python"
    run(python, "-I", "-m", "pip", "install", "--no-index", files["wheel"], cwd=scratch)
    run(
        python,
        "-I",
        "-c",
        "import spanpic, sys; assert spanpic.__version__ == sys.argv[1]",
        version,
        cwd=scratch,
    )
    run(python, "-I", "-m", "spanpic", "doctor", cwd=scratch)
    local = run(
        python,
        "-I",
        "-m",
        "spanpic",
        "lab",
        "--print",
        cwd=scratch,
        capture_output=True,
        text=True,
    ).stdout
    require("workspace.html" in local, "Installed workbench missing")
    agent = scratch / "agent/spanpic"
    run(python, "-I", "server.py", "--help", cwd=agent)
    run(python, "-m", "unittest", "test_server", cwd=agent)

    node = scratch / "node"
    node.mkdir()
    (node / "package.json").write_text('{"private":true}')
    run(
        "npm",
        "install",
        "--offline",
        "--ignore-scripts",
        "--no-audit",
        "--no-fund",
        files["node"],
        cwd=node,
    )
    package = node / "node_modules/spanpic"
    manifest = json.loads((package / "package.json").read_text())
    require(
        manifest["version"] == version and manifest["license"] == "MIT",
        "Check npm metadata",
    )
    for name in [*manifest["files"], "README.md", "package.json"]:
        same_file(package / name, ROOT / "sdk/js" / name)
    run(node / "node_modules/.bin/spanpic", "demo", cwd=node)
    run("node", "node_modules/spanpic/example.mjs", cwd=node)
    run(
        python,
        "-I",
        "-m",
        "spanpic",
        "check",
        "--before",
        "before.json",
        "--after",
        "after.json",
        cwd=node,
    )
    require((node / "spanpic-demo.html").is_file(), "Node demo missing")

    with zipfile.ZipFile(files["vscode"]) as archive:
        archive.extractall(scratch / "vscode")
    extension = scratch / "vscode/extension"
    info = json.loads((extension / "package.json").read_text())
    require(
        info["version"] == version
        and info["license"] == "MIT"
        and info["publisher"] == "rubyxbtc",
        "Check VSIX metadata",
    )
    same_file(extension / "LICENSE.txt", ROOT / "LICENSE")
    same_file(extension / info["icon"], ROOT / "assets/icon.png")
    for path in ("extension.js", "package.nls.json", "package.nls.id.json"):
        same_file(extension / path, ROOT / "integrations/vscode" / path)
    shutil.copy(ROOT / "integrations/vscode/test.cjs", extension)
    run(
        "node",
        "--test",
        "test.cjs",
        cwd=extension,
        env=dict(os.environ, SPANPIC_TEST_PYTHON=str(python)),
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "directory",
        type=Path,
        help="New output directory, or existing downloads for --verify",
    )
    parser.add_argument(
        "--verify",
        action="store_true",
        help="Test trusted downloads against this checkout",
    )
    args = parser.parse_args()
    require(
        not git("status", "--porcelain", "--untracked-files=no"),
        "Commit tracked changes before packaging",
    )
    version = versions()
    output = args.directory.resolve()
    if not args.verify:
        require(
            (ROOT / "tools/node_modules/.bin/vsce").is_file(),
            "Run npm ci --prefix tools --ignore-scripts first",
        )
        require(not output.exists(), "Choose a new output directory")
        output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=None if args.verify else output.parent) as tmp:
        scratch = Path(tmp).resolve()
        folder = output if args.verify else scratch / "release"
        files = {key: folder / name for key, name in names(version).items()}
        if not args.verify:
            folder.mkdir()
            build(files, scratch)
        verify(files, version, scratch)
        if not args.verify:
            require(not output.exists(), "Output path appeared during build")
            folder.rename(output)
    print(f"Verified SpanPic {version} at {git('rev-parse', 'HEAD')} in {output}")


if __name__ == "__main__":
    main()
