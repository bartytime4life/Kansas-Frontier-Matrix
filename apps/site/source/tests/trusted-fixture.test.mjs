import assert from "node:assert/strict";
import test from "node:test";
import { compileFixture, mockedFetch, runFixture } from "./helpers/trusted-fixture.mjs";

test("fixture globals are fresh and host capabilities require explicit bindings", () => {
  const value = { calls: 0 };
  const result = runFixture("globalThis.seen = true; state.calls++; return state;", { state: value });
  assert.equal(result, value);
  assert.equal(value.calls, 1);
  assert.equal(runFixture("return typeof seen;"), "undefined");
  assert.equal(runFixture("return [typeof process, typeof fetch, typeof require, typeof Buffer].join(',');"),
    "undefined,undefined,undefined,undefined");
  assert.equal(runFixture("return fetch();", { fetch: () => "fixture" }), "fixture");
});

test("fixture bindings reject invalid or repeated names before executing", () => {
  for (const names of [["item", "item"], ["not valid"], ["a,b"], [1], ["value = 3"]]) {
    assert.throws(() => compileFixture("return 0;", names), TypeError);
  }
  assert.equal(compileFixture("return a + b;", ["a", "b"])(2, 3), 5);
});

test("fixture transport refuses to use native fetch", t => {
  assert.throws(() => mockedFetch(), /Missing test fetch mock/);
  const fake = t.mock.method(globalThis, "fetch", value => value);
  assert.equal(mockedFetch("fixture"), "fixture");
  assert.equal(fake.mock.callCount(), 1);
});
