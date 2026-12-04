"""Local example. Install fastapi and uvicorn, then run uvicorn example_fastapi:app."""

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
    # Exercise the route in-process with httpx installed.
    from fastapi.testclient import TestClient

    with TestClient(app) as client:
        client.get("/search").raise_for_status()
    print(recent[-1].save("request.html"))
