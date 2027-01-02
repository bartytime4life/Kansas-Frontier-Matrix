# Search

`/knowledge` is the one search. The search button on every page, the box in the Menu, `/search` and the "not found" page all open it.
It replaced a list of dataset rows on December 29, 2026. The address did not change.

## What comes back

1. **The best match**: one card with the answer or the page, its source, and at most three ways on.
2. Places, pages, records and data to download. Each shows at most four, and none is drawn when it has nothing.
3. "See all matching records" lists every one, 40 to a page (`&records=2`).

The page is drawn on the server, so it works without scripts, and Back, Reload and a sent link show the same thing.

## How words are read

`app/site-search.ts` takes them apart in this order:

- **Places**: the 105 counties and every place the census counted. A shared name means the one with the most people, unless "county" follows it.
  When that is a county, the answer about its people also gives the town's count: Shawnee is a county, and a city in Johnson County.
- **Rivers and creeks**: a name with "river" or "creek" after it is the water, and not the county or the town of that name. "The Neosho River" is not Neosho County.
  Only the water it carries and how it is right now are answered (`RIVER_WORDS`), and not how wide or how clean it is.
- **Towns named by an everyday word** (`WORD_TOWNS`: Gas, Speed, Liberal) count only where a place belongs: after "in" or "near", before "Kansas", beside another place, or beside
  what is asked of a place ("population for Liberal"). A name that is typed for the thing itself more often (`THINGS`: gas, bison, rock) needs more than that.
  "Buffalo population" may mean either, so this page shows the town and the chat does not.
- **A year**, from 1850 on. An answer about the worst, the last or the largest is for the whole record, so a question that also names a year only gets one where the tables have that year.
  "Last year" is the year before this one, even while its figures are not out.
- **A subject**, from the `SUBJECTS` list: the words people use, the section of the county page, and the topic on the map.
- **An everyday topic**, from `app/search-topics.ts`: "salt mine", "flood zone", "property tax". Its words can come in any order. It answers
  before a subject does when it says more than the subject's name, so "wheat prices" is not the wheat harvest. A town's own name is never a topic.
- Words that only ask ("how many", "which county") are left out.

A place and a subject give that county's figure; a subject alone gives Kansas and the county at the top; two places give Compare.
Where no table has the state's own figure, the counties are added up (cattle, jobs) or averaged (rain), and the answer says so. In a year without a
figure for every county they are not.
Anything else goes to a page of that name, then to a record of that name, then to a dataset. When nothing matches, the nearest
place name is tried and the page says so.

Every figure comes from the tables the map uses (`app/arrive/figures.ts`). A missing one reads "No figure", never zero.
No model writes any of it.

## Adding to it

- A page is found by its title and description in `app/site-pages.ts`.
- A dataset is found once it is in `APPROVED_DATASETS` (`app/dataset-search.ts`, see `docs/knowledge-search-20261222.md`).
- A subject on the map needs one line in `SUBJECTS`.
- Anything else people type needs one entry in `SEARCH_TOPICS`: the words, one or two plain sentences and at most three links. `near` gives a better
  first link when a place was named.
- When the site has nothing, set `elsewhere`, say "We don’t have …" in the title and link the office that does. Open the link before adding it.
- Archaeological sites and burial places stay out on purpose. Their answers must never lead to a map of them.

## Whole questions

A question such as "when was the last big drought" is answered before all of that, by `app/site-answers.ts`: the last, the worst, now, how it
changed, the record year, all the years together, and a few facts of the whole state. Each rule needs every word of the question to be understood. One word it does not
know, "why" or "should", and it says nothing, so the search goes on as above. No rule writes a figure that is not in a table of this website.

- **A big drought** is half of Kansas or more in severe drought or worse. A break of up to thirteen weeks is part of it. The answer says so.
  The weeks are in `app/drought-weeks.generated.json`; run `node scripts/prepare-drought-weeks.mjs` now and then, and after a drought ends.
  Two weeks after the newest week on file, "right now" gives no figure and leads to the live map.
- **The last earthquake** is in `app/newest-earthquakes.generated.json`. Run `node scripts/prepare-newest-earthquakes.mjs` when that catalog changes.
- **The nations in the treaties** are listed by name, and a test holds the list against the records.

## One set of answers for Search and the chat

`app/site-reply.ts` is used by both. A question that the county tables settle (`server/kansas-county-chat.mjs`) is answered from them, on this page
too. "Who has the most cattle" asks them which county does, and "how much rain does Hays get" is looked up for its county.
Then comes the answer above, when `siteSearch()` is `sure` of it. Otherwise the chat asks the AI and shows the closest pages at once.

## When the nearest answer is not the answer

"How many people live in the county with the most wheat" has a subject and no odd word, and still the wheat harvest of Kansas is no answer to it.
This page may show the nearest figure it has. The chat speaks for itself, so it says only what was asked and leaves the rest to the AI.

`app/site-question.ts` has one rule for each thing that a question can ask for besides a place, a subject and a year, with the answers that do say it:

- `PARTS`, for a figure: a county or a town that is only described, all the years since one, a figure for each person or farm, an average, a share, how
  many, a change, the record of all years, which county or town, who, where, when, how long, what kind, the nearest one, and a few that belong to one
  subject (feedlots, yields, the wells in a county, all homes and not only the new ones, today's rain).
- `PAGE_PARTS`, for a page: how many, how much or how long, an average, a share, when, the most or the first, which one, what kind. The words that led
  to the page are left out first, so "how deep is my well" still opens the page on how deep the wells are.

When the chat gives a near answer, look for the word that it passed over and add a rule, or a word to the rule that has it. `tests/site-reply.test.mjs`
has a question for each rule, and fails for a rule without one.

## The questions on file

`tests/search-questions.mjs` lists 60 things a Kansan might type, from all eight kinds of work, with the best answer and its first link.
`ASKED` there has 54 more, as whole questions, each with words its answer must hold. `null` means the AI is asked, and the link is the closest page.
`tests/site-search.test.mjs` and `tests/site-reply.test.mjs` check every one. Change an answer there only for a better one.

The Data library keeps its own filter for its records.

## A misspelled subject

A word the site uses nowhere, one letter off a subject ("wheet", "ogalalla"), is put right and the page says which words it used. A town one letter
off has the first claim.

## A misspelled place

Only when the words typed find nothing does the page show the results for the nearest place name, and it says so. When something was found,
a place one letter off is offered as "Did you mean …?" and the results stay. Ordinary words such as "production" are in `FILLER`, so
"wheat production" is wheat, not the town of Protection.
