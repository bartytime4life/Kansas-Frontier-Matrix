# How every lab opens

Earthquakes, Tornado season and Daily air quality were the first three, on December 31, 2026. The pieces are in `app/labs/lab-frame.jsx`.

1. `LabOpening` holds the question, in plain words.
2. `LabPicture` holds one large picture of the records. It keeps its height while the records load.
3. `LabSay` is one sentence that says what the picture shows, with its numbers and years.
4. `LabControls` holds at most two controls. Any others go in `LabMore`, "Change what you see".
5. Up to three `LabPart` pieces hold the detail, closed. A link to anything inside a part opens it, also when the records arrive late.
6. One more `LabPart`, "Sources and method", holds station numbers, file rows, codes and limits. They stay in the downloads too.
7. `LabEnd` is one small row: the report, the downloads, the links and saving.

Steps 1 to 4 fit a phone's first screen (390 by 664). `tests/labs-open-on-picture.browser.mjs` checks this; it runs like the menu test in
[site-navigation-20261223.md](site-navigation-20261223.md).

## The pictures

- `dot-columns.jsx` stacks one dot for each record, by year or by month. The scale is ordinary and starts at zero. A year or month with
  nothing recorded says 0. The unfinished year is left out. Touch, a mouse or the arrow keys give the exact number, with its year.
- `daily-air-quality/air-year.jsx` draws a year as twelve rows of days. A day with no reading is an empty outline, never a zero. A dot marks
  the days at or above the chosen level, so color is not the only sign.
- No bar in a lab uses a logarithm. When a count is too small to see, its number is printed beside it.
