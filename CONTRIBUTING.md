# Working on SpanPic

A useful bug report often fits in three lines. Tell us what you ran, what you expected and what happened. Include the version and a small invented example when a timing looks wrong. Report [security problems privately](SECURITY.md).

For larger changes, describe the question you want SpanPic to answer in an issue first. Follow the [code of conduct](CODE_OF_CONDUCT.md) in reviews. Credit the people whose work you use.

## Run a change locally

Start at the repository root. Python 3.10 or later runs the core tests without installing dependencies. Use a current Node.js LTS release for the JavaScript recorder.

```sh
python -m unittest
python example_async.py
npm test --prefix sdk/js
```

Work in a virtual environment for the optional integrations. The agent tests import the installed parser, so install your checkout first.

```sh
python -m pip install -e ".[fastapi-example]" playwright pillow
python -m playwright install chromium
python -m unittest discover -s integrations/agent
python example_fastapi.py
```

Use local fixtures for HTTP requests and model calls. Never commit recordings from a real service. Review even synthetic screenshots for file paths and private browser tabs.

## Change a report or the workbench

Edit the report in `web/`. Edit Python logic above the generated template in `spanpic.py`. The workbench shell lives in `lab.html`. Keep English and Indonesian labels together and preserve user-supplied names when switching languages.

```sh
python build_viewer.py
python build_viewer.py --check
python check_viewer.py
python check_evidence.py
python check_exports.py
python check_lab.py
python check_inspect.py
python check_models.py
```

Commit changed outputs alongside their sources. The builder updates the template in `spanpic.py`, the Node template in `sdk/js/viewer.html`, the public demo in `index.html` and the installed workbench in `web/workspace.html`.

For an interface change, try the [comparison walkthrough](https://rubyxbtc.github.io/spanpic/docs.html#evidence) with the keyboard and at a narrow width. Check the saved HTML with networking off. Attach a narrow and a desktop screenshot to your pull request. For a calculation change, include a regression test with numbers a reviewer can check by hand.

See the [release guide](RELEASING.md) for package tests and artwork sources.

## Static checks

The viewer CI job lists the exact Python checks and tool versions. It checks function bodies even where the public API has no annotations. For JavaScript and TypeScript, use Prettier 3.10.2 with the existing line widths. From a POSIX shell with Prettier on your path, run

```sh
prettier --check 'web/*.js' '!web/viewer.js' 'integrations/vscode/*.{js,cjs}'
prettier --print-width 100 --check web/viewer.js 'sdk/js/*.{cjs,mjs,ts,mts}'
```

After formatting browser sources, regenerate the viewer. The builder also updates content hashes in workbench asset URLs so a new page can load the matching scripts in a returning browser.
