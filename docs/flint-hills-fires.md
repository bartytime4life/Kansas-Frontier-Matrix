# Flint Hills fires (`/labs/flint-hills-fires`)

A lab page, not a released dataset. Inputs and checksums are in `data/lab-sources/flint-hills-fires/README.md`.

- **1986–2007 and 2009 onward are different records.** Before 2009 the source holds single large fires (0 to 33 a year). From 2009 it
  maps the whole region from every usable spring image. Never draw a trend across 2009, and never fill in the years without a record
  (1990, 1992, 1997, 1999, 2005, 2006, 2008).
- In 2001, 2002 and 2004 every recorded fire was in Oklahoma. The page says so instead of showing a plain zero.
- Mohler and Goodin (2012), a separate count from other satellites, mapped more in every year that both cover: in hectares, 1,077,588 in 2003,
  1,212,281 in 2009 and 905,738 in 2010, for Kansas and Oklahoma. The totals here are a minimum.
- Acres are measured from the outlines on a 30 m grid (EPSG:5070), cut at the Kansas line, and counted once a year. The source also
  lists acres for each image. For 15 images from 2009 on, the two differ by more than 2%, and 12 of those outlines are larger. One listed
  figure (March 23, 2010) is exactly twice its outline. We could not find a published reason, so `source_records.csv` keeps both.
- "How often" counts springs from 2009 to 2025 only. A map pixel is 150 m wide and shows the average of its 25 measured cells.
- The source publishes a new version most years. To update, rerun the script, then check the figures written into `page.tsx`; the tests
  hold most of them.
