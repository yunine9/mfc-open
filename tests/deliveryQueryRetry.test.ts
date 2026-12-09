import assert from "node:assert/strict";
import { test } from "node:test";
import { deliveryQueryRetryNotice, nextDeliveryQueryRetry, type DeliveryQueryRetry } from "../src/deliveryQueryRetry.ts";

test("连续三次失败后按 1、5、15 分钟退避，等待上限 15 分钟", t => {
  t.mock.method(Date, "now", () => 1000);
  let state: DeliveryQueryRetry | undefined;
  for (const delay of [30_000, 30_000, 60_000, 300_000, 900_000, 900_000]) {
    state = nextDeliveryQueryRetry(state, 30_000);
    assert.equal(state.nextAt, 1000 + delay);
  }
  assert.equal(nextDeliveryQueryRetry(state, 30_000, 15_000).nextAt, 15_000);
  assert.equal(nextDeliveryQueryRetry(undefined, 30_000).nextAt, 31_000);
});

test("核验先到期时，提示到期时间", t => {
  t.mock.method(Date, "now", () => 1000);
  assert.equal(deliveryQueryRetryNotice("流水线查询", { failures: 3, nextAt: 61_000 }, 21_000),
    "流水线查询受阻，本轮核验将在 20 秒后到期");
});
