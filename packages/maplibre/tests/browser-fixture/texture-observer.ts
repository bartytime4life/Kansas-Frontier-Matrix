// Test-only instrumentation on one actual context, installed after initial load.
// API object lifetime is observable here; physical GPU memory reclamation is not.
export function observeTextures(gl: WebGL2RenderingContext) {
  const originalCreate = gl.createTexture, originalDelete = gl.deleteTexture;
  const createDescriptor = Object.getOwnPropertyDescriptor(gl, "createTexture");
  const deleteDescriptor = Object.getOwnPropertyDescriptor(gl, "deleteTexture");
  const active = new Set<WebGLTexture>();
  let created = 0, deleted = 0, nullCreates = 0, unobservedDeletes = 0, deleteStillLive = 0;
  gl.createTexture = () => {
    const texture = originalCreate.call(gl);
    if (texture) { created++; active.add(texture); }
    else nullCreates++;
    return texture;
  };
  gl.deleteTexture = texture => {
    originalDelete.call(gl, texture);
    if (!texture) return;
    if (active.delete(texture)) {
      deleted++;
      if (gl.isTexture(texture)) deleteStillLive++;
    } else unobservedDeletes++;
  };
  const counts = () => ({ created, deleted, active: active.size });
  const snapshot = () => ({
    ...counts(), live: [...active].filter(texture => gl.isTexture(texture)).length,
    nullCreates, unobservedDeletes, deleteStillLive, contextLost: gl.isContextLost(),
  });
  function stop() {
    if (createDescriptor) Object.defineProperty(gl, "createTexture", createDescriptor);
    else Reflect.deleteProperty(gl, "createTexture");
    if (deleteDescriptor) Object.defineProperty(gl, "deleteTexture", deleteDescriptor);
    else Reflect.deleteProperty(gl, "deleteTexture");
    return gl.createTexture === originalCreate && gl.deleteTexture === originalDelete;
  }
  return { counts, snapshot, stop };
}
