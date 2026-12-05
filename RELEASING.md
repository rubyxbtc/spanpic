# Releasing SpanPic on GitHub

## Choose the commit

1. Check the open issues, existing tags, release assets and current Pages source. Review branch rules, workflow triggers and permissions before pushing.
2. Match the version across Python, Node, Rust (including its lockfile), the VS Code extension, examples, download links and changelog. Note any migration, changed defaults and a way back to the last working version. Preserve the MIT notice and contributor credits.
3. Follow [CONTRIBUTING.md](CONTRIBUTING.md). Run the relevant checks on the reviewed commit. Wait for required checks, including cross-language and desktop jobs when affected. Record the exact merged SHA and retest if it changed.
4. Test the [comparison walkthrough](https://rubyxbtc.github.io/spanpic/docs.html#evidence) in both languages from the Pages subpath and offline. Check the public preview against an actual report. Use simulated data in screenshots.

The artwork source is `logo.svg`. With Inkscape, DejaVu Sans and Pillow installed, `python tools/brand.py` renders the cover and both copies of the icon. The cover uses the sample timings and rasterized DejaVu Sans lettering. The screenshot in `assets/review.png` comes from the running viewer. Refresh it separately when the interface changes.

## Build portable files

From a clean Git checkout on Linux, use Python 3.12 and Node 24 with npm. Start in a fresh virtual environment. Review dependency changes before installing. The lock under `tools/` is for VSIX packaging. It overrides the packager's minimatch version to address glob matching advisories. Revisit that override when updating the packager.

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install "setuptools>=77" wheel build twine
npm ci --prefix tools --ignore-scripts --no-audit --no-fund
python tools/release.py ../portable
```

Choose a new output directory. The builder reads committed files from `git archive HEAD`. It checks the generated viewer, builds the wheel and source archive, packs the Node recorder and VSIX, and assembles the workbench and agent ZIP files. It writes `SHA256SUMS.txt` and checks fresh installations, a Node-to-Python trace, agent tests and extension commands with a simulated editor host. Also try the VSIX in a real editor before claiming editor coverage.

For a repeat build use the same commit, environment and tool versions. Record `python -m pip freeze`, `node --version` and `npm --version` without private paths or credentials. Build into a second directory and compare the manifests. Archive timestamps are normalized. Changes to Python packaging tools, operating system or compression libraries can still change bytes.

The Tests workflow also produces a `spanpic-portable` artifact on main pushes and manual runs. Pick one verified set from the intended SHA. Keep the six packages and their matching manifest together.

## Publish and check

- A branch push or pull request runs tests. Desktop jobs also run for matching paths on main pushes and pull requests. Check the Pages deployment separately after merging. A tag push starts tests and language checks. Creating a tag alone does not upload the packages.
- With release approval and passing checks, create the `vX.Y.Z` tag at the tested SHA and prepare the GitHub release. Check for an existing tag or release first. Include migration notes, known limits and the six portable downloads with their manifest.
- To build desktop archives only, run **Desktop bundles** with the tag field empty. To attach them, dispatch at the same commit with the existing release tag. Each platform opens its app in a smoke test. Only the separate upload job writes to the release. It checks the tag, SHA and platform checksum and refuses to overwrite existing assets. Windows and macOS use the project icon. The builds have no publisher signature or Apple notarization.
- This process stays on GitHub. The separate PyPI workflow needs a manual tag dispatch, a configured trusted publisher and explicit authorization. Leave it idle for GitHub releases.
- After publication, download the assets from the public page. Compare each desktop archive with its own `.sha256` file. Verify the six portable files from the matching checkout using the command below. Only run this on trusted downloads because it executes the packages. Try the public install instructions in an empty directory and check the deployed Pages version in a fresh browser and a returning one.

```sh
python tools/release.py --verify ../downloads
```

If one job fails, inspect the logs and already published files before retrying that job. Keep the failing channel marked incomplete. For a bad deployment, revert the affected change through review and verify the replacement deployment. For a published defect, document the last working version and ship a correction under a new tag. Preserve published tags and assets so recorded checksums remain useful.
