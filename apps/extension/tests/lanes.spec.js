import { expect, test } from "@playwright/test";

import { BusyError, Lane, LaneMap } from "../lanes.js";

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test("a lane serves its waiters in arrival order", async () => {
  const lane = new Lane();
  const order = [];
  const release = await lane.acquire("tab 1");
  const others = [1, 2, 3].map((n) =>
    lane.acquire("tab 1").then((next) => {
      order.push(n);
      next();
      next(); // releasing twice must not let two in
    }),
  );
  await tick();
  expect(order).toEqual([]);
  release();
  await Promise.all(others);
  expect(order).toEqual([1, 2, 3]);
  expect(lane.idle).toBe(true);
});

test("a waiter that gives up does not hold the lane", async () => {
  const lane = new Lane();
  const release = await lane.acquire("tab 7");
  const gaveUp = lane.acquire("tab 7", Date.now() + 10);
  const patient = lane.acquire("tab 7");
  await expect(gaveUp).rejects.toBeInstanceOf(BusyError);
  await expect(gaveUp).rejects.toThrow(/^Busy: tab 7 .* Nothing was sent/);
  release();
  (await patient)();
  expect(lane.idle).toBe(true);
});

test("different keys overlap, one key does not, and lanes are not kept", async () => {
  const lanes = new LaneMap();
  const order = [];
  const run = (name, key) =>
    lanes.run(key, `tab ${key}`, Infinity, async () => {
      order.push(`${name}:start`);
      await new Promise((resolve) => setTimeout(resolve, 10));
      order.push(`${name}:end`);
      if (name === "a") throw new Error("a failed");
    });
  const outcomes = await Promise.allSettled([
    run("a", 1),
    run("b", 1),
    run("c", 2),
  ]);
  expect(outcomes.map(({ status }) => status)).toEqual([
    "rejected",
    "fulfilled",
    "fulfilled",
  ]);
  expect(order.indexOf("c:start")).toBeLessThan(order.indexOf("a:end"));
  expect(order.indexOf("a:end")).toBeLessThan(order.indexOf("b:start"));
  expect(lanes.size).toBe(0);
});
