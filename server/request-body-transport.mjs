import { AsyncLocalStorage } from 'node:async_hooks';

// The delivery layer and framework route bundles must see the same request
// context, without trusting an inbound header or retaining a global request map.
const shared = Symbol.for('kfm.request-body-transport.v1');
const transport = globalThis[shared] ??= new AsyncLocalStorage();

export function withRequestBodyTransport(request, response, handle) {
  return transport.run({ request, response, pending: new Map() }, handle);
}

export function discardRequestBody(body) {
  if (!body) return;
  const cancel = () => { void body.cancel().catch(() => {}); };
  const context = transport.getStore();
  if (!context || context.request.complete || context.response.destroyed || context.response.writableFinished) {
    cancel(); return;
  }
  // Readable.toWeb(IncomingMessage).cancel() destroys an unfinished request's
  // socket. Stop consuming now, but let the rejection reach that socket before
  // cancellation. The connection cannot be reused with an unread request body.
  const { request, response, pending } = context;
  request.pause(); response.shouldKeepAlive = false;
  if (!response.headersSent) response.setHeader('Connection', 'close');
  if (pending.has(body)) return;
  const cleanup = () => {
    response.off('finish', cleanup); response.off('close', cleanup);
    pending.delete(body); cancel();
  };
  pending.set(body, cleanup);
  response.once('finish', cleanup); response.once('close', cleanup);
}
