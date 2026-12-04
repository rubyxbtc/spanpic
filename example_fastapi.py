"""From the checkout, run `pip install ".[fastapi-example]"` and `python example_fastapi.py`."""

import asyncio
from collections import deque

from fastapi import FastAPI

from spanpic import SpanPicMiddleware, current_trace

app = FastAPI()
# Keep a bounded sample for local inspection. Use a queue for slow storage.
recent = deque(maxlen=10)
app.add_middleware(SpanPicMiddleware, on_trace=recent.append)


@app.get("/search")
async def search():
    with current_trace().span("Look up inventory"):
        await asyncio.sleep(0.03)
    return {"available": True}


if __name__ == "__main__":
    from fastapi.testclient import TestClient

    with TestClient(app) as client:
        response = client.get("/search")
        response.raise_for_status()
        if response.json() != {"available": True} or len(recent) != 1:
            raise RuntimeError("Expected one traced inventory lookup")
    print(recent[-1].save("request.html"))
