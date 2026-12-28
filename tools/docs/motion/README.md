# Recording the website

Makes the moving pictures in [`docs/gallery/motion/`](../../../docs/gallery/motion/README.md) from the public website.

```bash
node tools/docs/motion/record.mjs /tmp/kfm-frames
python3 tools/docs/motion/encode.py /tmp/kfm-frames
```

`record.mjs` needs Playwright with Chromium, and `encode.py` needs Pillow. Add a name, such as `light-table`, to make only
that one. Set `KFM_SITE` to record another copy of the website.

The recorder moves the page's own clock one frame at a time, so every frame is drawn in full even on a slow computer. It
changes nothing else on the page, apart from the arrow. The opening shows live temperatures, so its picture differs each time.

After recording, look at every picture, then change the dates in `docs/gallery/motion/README.md` and in the pages that show them.
`tests/docs/test_motion_pictures.py` checks the size, the still and the single play.
