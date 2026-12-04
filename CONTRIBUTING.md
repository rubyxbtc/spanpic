# Working on SpanPic

For a bug, share the smallest example you can reproduce and the result you expected. Replace real labels and customer data before attaching a trace. For a larger feature, open an issue so we can agree on the use case first.

Run these commands from the repository root with Python 3.10 or newer.

```sh
python -m unittest
python example_async.py
```

Edit the viewer in `web/`. Python code and demo data live above the generated template in `spanpic.py`. Run `python build_viewer.py` and commit all three outputs together (`spanpic.py`, `sdk/js/viewer.html`, and `index.html`). Check the result with `python build_viewer.py --check`. Keep English and Indonesian labels together. Leave user-supplied names unchanged when switching languages.

For changes to the viewer or middleware, use a virtual environment.

```sh
python -m pip install ".[fastapi-example]" playwright pillow
python -m playwright install chromium
python check_viewer.py
python check_exports.py
python -m unittest discover -s integrations/agent
npm test --prefix sdk/js
python example_fastapi.py
```

Include a regression test where possible. For a visual change, attach a narrow screenshot and a desktop screenshot. Keep generated traces out of the commit.

The workbench lives in `lab.html` and the separate scripts in `web/`. Rebuild after changing the shell. This also updates `web/workspace.html` for the Python package and desktop app. Test both pages without a network connection. Use local fixtures for model calls and HTTP tests.

```sh
python check_lab.py
python check_inspect.py
python check_models.py
```
