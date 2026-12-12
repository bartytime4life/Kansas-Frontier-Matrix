// Reserve capacity before buffering an untrusted request, even when its signature
// can only be checked after the body arrives. No waiting queue retains requests.
import { discardRequestBody } from './request-body-transport.mjs';

export const REQUEST_BODY_LIMITS = Object.freeze({ readers: 4, bytes: 4 * 1024 * 1024 });
const cancel = request => discardRequestBody(request.body);

export function createRequestBodyBudget({ readers, bytes } = REQUEST_BODY_LIMITS) {
  if (!Number.isSafeInteger(readers) || readers < 1 || !Number.isSafeInteger(bytes) || bytes < 1) throw new RangeError('Invalid request body budget');
  let active = 0, reserved = 0;
  return Object.freeze({
    async run(request, maximum, read) {
      if (!Number.isSafeInteger(maximum) || maximum < 1) throw new RangeError('Invalid request body maximum');
      if (active >= readers || maximum > bytes - reserved) {
        cancel(request);
        throw Object.assign(new Error('REQUEST_BODY_BUSY'), { code: 'REQUEST_BODY_BUSY' });
      }
      active++; reserved += maximum;
      try { return await read(); }
      catch (error) { cancel(request); throw error; }
      finally { active--; reserved -= maximum; }
    },
  });
}

// Framework route bundles and the two relay instances must share one budget.
// The byte reservation bounds buffered input; temporary copies and Node's own
// socket buffers are separate allocations.
const shared = Symbol.for('kfm.request-body-budget.v1');
export const requestBodyBudget = globalThis[shared] ??= createRequestBodyBudget();

const bodyError = code => Object.assign(new Error(code), { code });

// Transport-only reader. Keeping it outside pipeline-contract.mjs preserves
// the recipe digest that existing owner release approvals bind.
export function readRequestBody(request, { maximum, timeoutMs }) {
  return requestBodyBudget.run(request, maximum, async () => {
    const length = request.headers.get('content-length');
    if (length !== null && (!/^\d+$/.test(length) || Number(length) > maximum)) throw bodyError('BYTE_LIMIT');
    if (!request.body) {
      if (length !== null && Number(length) !== 0) throw bodyError('BODY_INCOMPLETE');
      return Buffer.alloc(0);
    }
    const reader = request.body.getReader(), chunks = [];
    let bytes = 0, timer, onAbort;
    const stopped = new Promise((_, reject) => {
      timer = setTimeout(() => reject(bodyError('BODY_TIMEOUT')), timeoutMs);
      onAbort = () => reject(bodyError('BODY_ABORTED'));
      request.signal.addEventListener('abort', onAbort, { once: true });
    });
    try {
      if (request.signal.aborted) throw bodyError('BODY_ABORTED');
      for (;;) {
        const part = await Promise.race([reader.read(), stopped]);
        if (request.signal.aborted) throw bodyError('BODY_ABORTED');
        if (part.done) break;
        bytes += part.value.byteLength;
        if (bytes > maximum) throw bodyError('BYTE_LIMIT');
        chunks.push(Buffer.from(part.value));
      }
      if (length !== null && bytes !== Number(length)) throw bodyError('BODY_INCOMPLETE');
      return Buffer.concat(chunks, bytes);
    } finally {
      clearTimeout(timer); request.signal.removeEventListener('abort', onAbort);
      // A canceled source may never settle its cancellation promise. Capacity
      // belongs to our stopped reader, not that source's cleanup promise.
      reader.releaseLock(); cancel(request);
    }
  });
}
