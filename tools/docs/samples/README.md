# Sample evidence brief

Makes the two-page sample that [Use KFM for a project](../../../docs/help/work-with-kfm.md) shows to clients.

```bash
python3 tools/docs/samples/build_wheat_brief.py                  # the page and its table
python3 tools/docs/samples/build_wheat_brief.py --check          # is anything out of date?
python3 tools/docs/samples/build_wheat_brief.py --pdf chromium   # the PDF too
```

Every figure is computed from the released crops table. A sentence that the table no longer supports stops the build.
`docs/help/samples/sumner-county-wheat.webp` is a picture of the first page. Make it again when the PDF changes.
