# Kansas history stories

Twelve sourced stories sit under the map on `/kansas-through-time` (`app/kansas-stories.ts`, `app/kansas-through-time/stories.tsx`).
Choosing one moves the slider and layer to its year and outlines its counties. County figures are read from the released tables.

Six of them return the stories removed as unused files in `32f2ca3e` (December 6, 2026). The welcome screen had already replaced
them with live maps, so nothing displayed them. The other six (Medicine Lodge, the grasshopper plague, Susanna Salter, the 1951 flood, the Dockum
sit-in and Greensburg) are new. The old video clips are not restored. They were large, and these errors
were drawn into them. Checked on 2026-12-22:

| Earlier version | Now |
| --- | --- |
| Nicodemus plotted at 39.676° N, about 20 miles north of the town (39.386° N) | Graham County is outlined |
| Mine Creek picture labelled "historical campaign map" | It is Samuel Reader's 1865 watercolor of prisoners taken after the Battle of the Blue, and the caption says so |
| Rolla photograph dated April 14, 1935 with no caveat | The caption adds that the note sent with it is dated May 6 |
| Summaries without figures | Figures added from the linked National Park Service, Kansas Historical Society, National Weather Service and National Archives pages |

National Park Service pages differ on the size of Quantrill's force (about 400 or about 450) and one gives May 14 as well as
May 17, 1954 for the Brown decision. For the 1951 flood the Weather Service counts 24 deaths and the Kansas Historical
Society 28; the card gives both. The stories use the Quantrill page's 450, and May 17, which the National Archives gives.

Pictures are in `public/history/stories/`, resized to at most 960 pixels from the files kept at
`32f2ca3e^:scripts/welcome-history/source-images/`. Five of those six are public domain. The Monroe School photograph is CC BY-SA 4.0 and
is credited on its card.

Two of the new stories have pictures: a Library of Congress scan with no known restrictions (Medicine Lodge, reproduction
number LC-USZ62-92503) and a National Weather Service photograph (Greensburg). The other four have none, because no picture
with rights that could be confirmed was found on 2026-12-22. The 1951 flood photographs on government sites are credited
to a private photographer and newspapers.
