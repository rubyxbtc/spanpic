"""Run python example_async.py. The waits simulate independent backend calls."""

import asyncio

from spanpic import Trace


async def main():
    trace = Trace("Search request")

    @trace.track("Search documents")
    async def search():
        await asyncio.sleep(0.12)

    @trace.track("Load preferences")
    async def preferences():
        await asyncio.sleep(0.08)

    with trace.span("Handle request"):
        await asyncio.gather(search(), preferences())
        with trace.span("Rank results"):
            await asyncio.sleep(0.03)

    print(trace.save("search.html"))
    print(trace.save("search.json"))


if __name__ == "__main__":
    asyncio.run(main())
