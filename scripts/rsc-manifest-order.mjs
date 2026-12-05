// @vitejs/plugin-rsc 0.5.26 collects dependencies before Vite 8 removes
// pure-CSS JavaScript placeholders. Collect after that cleanup so React's
// modulepreloads describe the final bundle and keep its extracted CSS.
/** @returns {import('vite').Plugin} */
export function rscManifestAfterCssPlugin() {
  return {
    name: 'kfm-rsc-manifest-after-css',
    apply: 'build',
    configResolved(config) {
      const matches = config.plugins.filter(plugin => plugin.name === 'rsc:virtual:vite-rsc/assets-manifest');
      if (matches.length !== 1) {
        throw new Error('Expected one Vite RSC assets-manifest plugin; review the pinned build compatibility hook');
      }
      const plugin = matches[0];
      const hook = plugin.generateBundle;
      const handler = typeof hook === 'function' ? hook : hook?.handler;
      if (typeof handler !== 'function') {
        throw new Error('Expected a Vite RSC assets-manifest generateBundle handler; review the pinned build compatibility hook');
      }
      plugin.generateBundle = {
        ...(typeof hook === 'object' ? hook : {}),
        order: 'post',
        handler,
      };
    },
  };
}
