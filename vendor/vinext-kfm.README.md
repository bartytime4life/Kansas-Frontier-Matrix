# Local runtime package

`vinext-0.0.50-kfm.1.tgz` is a source-preserving fork of `vinext@0.0.50`.
It removes an unused social-image generator dependency and replaces that
optional shim with an explicit unsupported response. KFM does not import that
shim. The package retains its upstream license and all runtime paths used by
this Site.

Fork SHA-256:
`853832fbe391cf1c33c8d3d47447ccf441ed5cb83beffdc8cb97b806db4b244c`

The kfm.1 tarball was removed on 2026-12-06 because `package.json` installs
kfm.2, which contains every kfm.1 change. Recover it from Git history if needed.


## Standalone compressed data-file repair candidate

The kfm.2 tarball was removed on 2026-12-23 because kfm.3 contains every kfm.2
change. Recover it from Git history if needed.

`vinext-0.0.50-kfm.2.tgz` retains kfm.1 and adds a bounded static-cache distinction:
`.gz`, `.br` and `.zst` files are transport variants only when their uncompressed
sibling exists. Standalone compressed files retain their own URL and bytes; gzip
data uses `application/gzip`, without `Content-Encoding`. Existing compressed
JavaScript/CSS negotiation remains intact. This repairs Node delivery only and
does not authorize publication of any held source asset.

Changed archive members: package metadata, static-file-cache.js and its embedded
source map. Upstream license and all other members remain unchanged.
SHA-256: `276f257130d285d8478403148737ae27f69fd5ee1ea86fdc8ce777cebe768b15`.

The owner clarified on 2026-10-13 that locations may remain precise when the
underlying data is public. Official KGS public-download records and its reuse
terms were checked for this candidate; see
[the scoped verification record](../docs/public-core-repair-20261013.md).
This clarification does not authorize private assets, source admission or
publication. The monorepo's separate PR #5110 containment is not changed here.
Tests use synthetic data, and the real-record journey runs on loopback.

## Compressed page-to-page navigation data

`vinext-0.0.50-kfm.3.tgz` retains kfm.2 and adds one entry, `text/x-component`,
to the list of response types `prod-server.js` compresses. Following a link or
prefetching a page downloads its React data in that type. Upstream compresses the
same page as HTML but sent this copy in full: 684 KB instead of 193 KB for
`/kansas-through-time`.

Changed archive members: package metadata, prod-server.js and its embedded source
map. All other members are byte-identical to kfm.2.
SHA-256: `837226f3b5c65874b8e2a55b7dc4cf89b7be37dd7bac9d534167cfd52effa45b`.
