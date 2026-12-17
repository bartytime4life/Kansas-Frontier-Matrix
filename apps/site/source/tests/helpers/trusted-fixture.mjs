import { compileFunction, createContext } from "node:vm";

// Test tooling only. The input is executable code from a reviewed checkout.
// A VM context separates fixture globals, but cannot sandbox untrusted source.
// Keep OS, network, module loading and application state out of the defaults.
export function compileFixture(body, names = []) {
  if (typeof body !== "string" || !Array.isArray(names) ||
      names.some(name => typeof name !== "string" || !/^[A-Za-z_$][\w$]*$/.test(name)) ||
      new Set(names).size !== names.length) {
    throw new TypeError("Expected fixture source and distinct binding names");
  }
  const parsingContext = createContext({
    // Keep platform errors, JSON results and stream buffers comparable across fixtures.
    Error, TypeError, RangeError, SyntaxError, JSON, Uint8Array, ArrayBuffer, DataView,
    AbortController, AbortSignal, Blob, DOMException, Event, Headers, ReadableStream,
    Request, Response, TextDecoder, TextEncoder, URL, URLSearchParams,
    structuredClone, queueMicrotask, performance, crypto, atob, btoa,
    setTimeout: (...args) => setTimeout(...args),
    clearTimeout: id => clearTimeout(id),
  }, { codeGeneration: { strings: false, wasm: false } });
  return compileFunction(body, names, { parsingContext, filename: "trusted-fixture.js" });
}

export function runFixture(body, bindings = {}) {
  const names = Object.keys(bindings);
  return compileFixture(body, names)(...names.map(name => bindings[name]));
}

// Existing transport tests install per-test mocks after module initialization.
export function mockedFetch(...args) {
  if (!globalThis.fetch?.mock) throw new Error("Missing test fetch mock");
  return globalThis.fetch(...args);
}
