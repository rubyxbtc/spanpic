// Run node example.mjs in a fresh directory. The delays stand in for independent requests.
import { setTimeout as wait } from "node:timers/promises";
import { Trace } from "./index.cjs";

async function search(concurrent) {
  const run = new Trace(concurrent ? "Concurrent" : "Sequential", { service: "api" });
  const orders = () => run.span("Orders", () => wait(85), { service: "orders" });
  const stock = () => run.span("Stock", () => wait(60), { service: "inventory" });
  await run.span("Search", async () => {
    if (concurrent) await Promise.all([orders(), stock()]);
    else {
      await orders();
      await stock();
    }
  });
  return run;
}

const before = await search(false);
const after = await search(true);
before.save("before.json");
after.save("after.json");
console.log(after.save("comparison.html", { baseline: before }));
