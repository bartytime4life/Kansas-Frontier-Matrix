# Garden City Sanborn comparison, inputs

- `street_corners.csv`: eight street corners measured on sheet 6 of the March 1920 Sanborn map (full-size pixels) and
  where the same street centre lines cross in the Census TIGER/Line 2025 roads for Finney County (UTM zone 14N, NAD83).
  Eighth and Laurel is left out because it did not line up with the other eight.
- `readings.csv`: what is inside each traced 1920 outline in the 1939 and 2023 photos. `building` means a roof covers
  most of the outline, `part` some of it, `open` none of it, and `unclear` that the photo does not settle it.
  Claude read these from the photos on December 23, 2026. They have not been checked against city records.
  Numbers follow the order in which `scripts/sanborn/prepare.py` finds the buildings.
