# Working on SpanPic

For a bug, share the smallest example you can reproduce and the result you expected. Replace real labels and customer data before attaching a trace. For a larger feature, open an issue so we can agree on the use case first.

Run these commands from the repository root with Python 3.10 or newer.

```sh
python -m unittest
python example_async.py
```

The report lives inside `spanpic.py` so a single copied module works offline. After editing the viewer or sample traces, regenerate the Pages demo with `python spanpic.py demo -o index.html --force`. The tests check that the two stay in sync.

For changes to the viewer or middleware, use a virtual environment.

```sh
python -m pip install playwright pillow fastapi httpx
python -m playwright install chromium
python check_viewer.py
python example_fastapi.py
```

Include a regression test where possible. For a visual change, attach a narrow screenshot and a desktop screenshot. Keep generated traces out of the commit.
