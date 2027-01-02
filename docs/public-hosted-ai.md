# Public hosted AI: discussion and released evidence

For a factual claim, follow the source reference and verify its edition. A discussion or a job completion message cannot approve data.

## Where the chat's instructions live — December 29, 2026

The chat's own wording is a private setting on the web host, `KFM_CHAT_INSTRUCTIONS`, and is
not kept in this repository. It is JSON on one line with three texts: `rules`, `map` (sent only
when a question comes with a map view) and `closing`. If it is missing or damaged, the chat
uses the short wording in `server/hosted-ai-prompt.mjs`. The limits that protect visitors do
not depend on either one: questions are checked before the AI sees them, replies are checked
before a visitor does, and the AI has no tools.

Notes about the computers that run the chat and prepare the data are kept privately too.

## The website's own records answer first — January 1, 2027

Asked how the wells in Thomas County had changed, the live chat took 31 seconds to say that there was no data. Search had the figure. Now the
chat answers from the same place as Search, in this order, after the same checks for blocked topics as before:

1. The county tables and notes described below.
2. `siteReply()` in `app/site-reply.ts`: Search's own answer, when it understood the whole question. Reason code `SITE_ANSWER`. It names the
   figure, its date, its source and up to four links. The AI does not see the question. A figure that is only near the question is passed over:
   see "When the nearest answer is not the answer" in `docs/site-search.md`.
3. The AI. The job then carries `pages`, at most four of the closest pages, from the moment it waits. They stay under the reply.

When the AI's reply only says that there is no data and there are pages to show, the pages take its place (`SITE_PAGES_ONLY`). The chat's private
instructions, its hourly limits, its blocked topics and what the AI is given did not change. Every question still counts toward the limits.

The browser takes links from a fixed list only: the public pages of this website (`SITE_PAGE`) and the offices that Search names where the website
has nothing (`OFFICE_PAGE`). `tests/site-reply.test.mjs` checks that every link Search can show is on it.

## Comparisons between counties are looked up — December 28, 2026

On December 27 the live chat was asked which county grows the most wheat and said
Decatur. The website's own table says Sumner, with 12,358,000 bushels in 2025. Decatur
was 40th that year, and was never first in the 99 years on file. The model cannot see
the tables, so it guessed. Now the website answers such questions itself, in the same
moment, and the model does not see them.

**What can be compared.** More than 40 measures from the tables behind the county pages:

| Subject | Measures |
|---|---|
| People | Number of people (every year since 1980 and each census back to 1860), people to the square mile, growth in percent and in people, median age, people 65 and older, people under 20, bachelor's degrees |
| Money | Household income from two Census Bureau sources, home value, rent |
| Land and farms | Land area, farmland, number and size of farms |
| Crops | Wheat (since 1926), corn (since 1958), sorghum and soybeans (since 1940): harvest, yield and acres |
| Cattle | All cattle, beef cows and milk cows (since 1975), cattle in feedlots (1975 to 2013) |
| Weather | Rain and snow, and temperature over the year (both also for each year since 1895), July afternoons, January, warming, tornado and hail records |
| Earthquakes | Number (also for each year since 1973) and the strongest |
| Other | Jobs (since 1998), founding date, bridges, largest town |

**What a question may ask.**

- Which county has the most or the least, the second or the tenth, or the top five.
- Whether one county is the first, how it ranks, and which of two or three has more, with
  the difference.
- Which counties are past a limit, or between two: "more than 100,000 people" leaves out a
  county with exactly that many, and "at least 100,000" and "between 100,000 and 200,000"
  count it.
- How many counties gained or lost people, and whether one county did.
- Any of these for one year, "last year", "50 years ago", a decade, "the 1800s" or "ever".
- What somebody heard: "I heard Decatur grows the most wheat, is that right?" gets a no.

A question may go on from the one before: "And corn?", "Which one grows the least?", "In
1990?", "What about Reno County?", "Which ones?", "How many people live there?". Common
misspellings are read as the word that was meant.

**Questions about many years are settled by every year on file**, and never by the
latest one alone. "Is Sumner always the top wheat county?" gets a no: it led in 64 of 99
years. "Has Reno ever been first?" gets a yes: in 16 years, most recently in 1996.
"Always" means all of the years, "ever" at least one and "usually" more than half. "From
1990 to 2000", "since 2000", "in the 1930s" and "in the last 10 years" count the years
in that stretch. "The most ever grown" and "the wettest year" get the record: Sumner
grew 22,077,000 bushels of wheat in 1997. Where the words or the tables leave it open,
the answer has the count, or the latest figure and a line that says it is only that, and
no yes or no. That is so for land and tornado records, which have one figure for all the
years, and for "the coldest winter ever", because January has only an average.

The number of people has a figure for each year since 1980 and one census in ten years
before that, so the two are counted apart: Johnson County led in 26 of the 46 years since
1980, and Wyandotte County in 6 of the 12 censuses from 1860 to 1970.

**Every answer says how good it is.** It gives the year, the source and how many of the
105 counties have a figure, such as 71 for wheat in 2025. It says when counties tie: 32
share the earliest founding date. It says when two sources disagree: the lowest household
income is Woodson County's in one Census Bureau source and Chautauqua County's in the
other. A county without a figure is named as that and never counted as zero. The reply is
labelled "Checked list · not written by AI", keeps the reason `CHECKED_LIST_ONLY` and a
null answer, and links the map and ranking on `/counties`, the county's page and the
download.

**What gets a fixed note instead**, labelled "Site note · not written by AI" (reason
`SITE_NOTE`):

- A county in another state. KFM covers Kansas only, and says so. If Kansas has a county
  of the same name, the note names its county seat. It never says that the other county
  does not exist.
- A ranking by crime, poverty, deaths or damage. KFM does not make one.
- The weather right now. The note links the Today part of the page of the county in question, which has it.
- A comparison by something that KFM has no figures for. The model would only guess.

**A question that asks for more than a figure still goes to the model**, such as "Why
does Sumner County grow the most wheat?" or "Tell me about Finney County". The checked
facts and figures go along, and the visitor sees the same ones under the reply, under
"Checked facts · not written by AI", with a link to the county's page. They also stand
where a reply is held back. A question about a town goes to the model too, because the
county's figure is not the town's.

**Not covered:** part of the state ("the most people in western Kansas"), two limits at once
("over 100,000 people and 50,000 cattle"), which and how many counties grow a crop or
don't, and what only sounds like a measure ("wheat farms", "income growth", "cattle per
square mile"). Those get the nearest statewide answer, which says that it is only the
nearest, or the note.

| To do this | Change this |
|---|---|
| Add a measure, or reword one | `server/kansas-county-measures.mjs` |
| Teach the chat another way to ask | `RULES` in `server/kansas-county-questions.mjs`, with the wording in `tests/kansas-county-comparisons.test.mjs` |
| Change how an answer is worded | `server/kansas-county-rankings.mjs` |
| Change a note, or what goes to the model | `server/kansas-county-chat.mjs` |

The figures come from the same `app/*.generated.json` tables as the county pages, so a
new edition of a dataset reaches the chat with the page. The map on `/counties` gained
the measures that answers link to, and a link with `?by=wheat` opens it with that measure
and the whole ranking.

`tests/kansas-county-comparisons.test.mjs` reads the released files on its own. It
compares about 183,000 figures, the leader of every measure and every link.
`tests/kansas-county-chat.test.mjs` holds whole conversations, and
`tests/county-atlas.test.mjs` compares the map with the chat for all 105 counties.

A reply that is taller than the chat now opens at its start. Before, the chat jumped to
the end of it, and on a phone the county's name was out of sight.

Hourly limits, blocked topics, evidence search and the model's instructions are unchanged.
A chat window that was already open when this is published reports an error for the new
kinds of reply until the page is reloaded. To roll back, revert the change; nothing is
stored.

## Checked facts about each county go to the model — December 27, 2026

Asked about Barton County, which is in the middle of the state, the live chat put it
in "southwestern Kansas". The model has no facts of its own to look at, so it answered
from memory. Now a question that names a Kansas county takes that county's checked
facts along, right before the visitor's words:

> Barton County, Kansas: in central Kansas. County seat and largest town: Great Bend,
> 14,733 people in the 2020 census. Founded (created by law): February 26, 1867.
> Population of the whole county: 24,790 (Census Bureau estimate for July 1, 2025).

Every fact is copied from data this website has already released:

| Fact | Released dataset | What it is |
|---|---|---|
| Part of the state | `kansas-county-farms-v1` | The U.S. Department of Agriculture's district, one of nine, that the county page names |
| Founding date | `county-history-v2` | The date of the law that created the county, with its first name if that was different. Nine counties were founded twice, and both dates go along |
| Largest town | `kansas-places-v1` | The place with the most people in the 2020 census |
| Population | `kansas-county-population-estimates-v1` | The latest Census Bureau estimate, the same figure as on the county page |
| County seat | `server/kansas-county-seats.mjs` | The checked list described in the next section |

The districts split the map into three rows of three. Shawnee, Douglas and Johnson
counties are in the middle row, so the facts say "east-central" where many people
would say "northeast".

**A county in another state gets no Kansas facts.** "Kiowa County, Colorado", "Barton
County, MO", "Linn County in Missouri" and "Missouri's Clay County" get the note that KFM
covers Kansas only, or go to the model without facts, even when Kansas is named as well
("Does Jackson County, Missouri border Kansas?"). A state that is only a neighbor changes
nothing: "Does Seward County border Oklahoma?" is about Kansas.

**What a question is about.** "Barton County", "Barton Co.", "Ford and Finney
counties" and "more people than Sedgwick" in a question about counties all count. Rice,
Clay, Ford and other names that are also words count only as "Rice County", as "Rice,
Kansas" or with a capital in a question about counties. A question about a town, such
as "What county is Hays in?", gets one line that says which county it is in, without
the county's figures, because those would read as the town's. "How many people live
there?" goes on with the county of the question before it. A question that names a
county of its own leaves the earlier one behind, unless it compares the two, as in "Is
it larger than Ford County?". A county picked on the map comes along too. A question
that names more than 12 counties gets their county seats only.

The model still writes the reply, so it keeps its "unverified" label, and it can still
get something wrong. A reply that says the same of several counties may repeat a phrase
once for each of them. A reply that loops is still held back.

`tests/kansas-county-facts.test.mjs` reads the source tables on its own and compares
all 105 counties with what the chat sends. It also asks about all 105 names in each of
the other 49 states and the District of Columbia.

When one of the four datasets changes, run `node scripts/prepare-chat-county-facts.mjs`
and commit `server/kansas-county-facts.generated.json`. The test fails until that is
done. To roll back, revert the change; nothing is stored.

## County seats come from a checked list — December 27, 2026

On December 27 the live chat was asked for three county seats and named a wrong
town each time (Finney, Barton and Kiowa counties). The model has no list to look
at, so it answered from memory. `server/kansas-county-seats.mjs` now holds the
seat of each of the 105 counties, and the chat uses it in two ways.

**A plain county seat question never reaches the model.** "What is the county seat
of Finney County?", "Is Hays a county seat?", "List all county seats in Kansas" and
"What is the county seat here?" with a county picked on the map are looked up. The
reply is labelled "Checked list · not written by AI" and links the map behind the
list. It stays `ABSTAIN` with the reason `CHECKED_LIST_ONLY` and a null answer,
because the list is a reference and not a KFM evidence release.

The list replies only when the question asks for a name and nothing else. One word
more, such as "first" or "why", sends the question to the model, and so does
"What does the county seat do?" or "Where is it?". For a county in another state
the model gets no Kansas names either.

Wichita, Ottawa and Johnson are each a county and the seat of a different county.
Without "County" or "city of" in the question, the reply names both.

**The model gets the checked names with every other question about a county**, among
the facts in the section above. A question about county seats that names no county gets
the whole list. If a very long question leaves no room, the facts are left out and the
question is kept. The model's reply keeps its "unverified" label, and it can still be
wrong about a county that the question does not name.

How the list was checked: two public lists
([KSGenWeb](https://ksgenweb.org/county.html) and
[Legends of Kansas](https://legendsofkansas.com/counties.html)) and
[a University of Kansas map](https://ksdata.ku.edu/ksdata/ksah/rankings/cntyseat.pdf)
agree on all 105, apart from spelling. `tests/kansas-county-seats.test.mjs` checks
that every seat is a current city of its county in `data/kansas-places-v1`, and asks
for every county in several wordings.

These replies arrive at once, so the chat now scrolls to a new reply before the
page is drawn. Until now a reply that came that fast could land below the visible
part of the chat.

If a county seat ever moves, change its line and the `checked` date in the list.
Hourly limits, blocked topics, evidence search and the model's instructions are
unchanged. A chat window that was already open when this is published reports an
error for these replies until the page is reloaded, because its older code does not
know the new kind of reply. To roll back, revert the change; nothing is stored.

## What visitors can see about the model — December 26, 2026

The chat header, the public status answer, page descriptions and labels say that
AI answers. They do not name the model, its provider or where it runs. The server
still checks the model's exact identity on every reply, and still refuses a
different one.

`tests/public-model-name.test.mjs` renders every public page and follows every
script of the build. It fails if a model name comes back in words a visitor could
read. Class names, element ids and two older routes that are switched off still
carry a model family's name, because other code depends on them.

To confirm which model answers after a change, see "Change the chat model" in
[the home kit guide](../scripts/home-inference/README.md). To roll back, revert the
change; no setting or stored data is involved.

## Client response checks — December 1, 2026

Chat checks each successful response before it can replace readiness, an accepted
job, source links or an export. Readiness flags must be booleans and internally
consistent. Job reads must match the requested opaque ID and use a known state;
only completed jobs carry results. Public results remain `ABSTAIN`, `DENY` or
`ERROR`, with no factual answer. Discussion, deterministic source summaries and
released-record references retain their separate result channels. Text is bounded
in UTF-8 bytes; links retain the existing public/same-origin record and KGS source
routes, including exact same-origin Preview links without rewriting their identity.
Unknown response properties are omitted from client state.

The existing twelve-second request signal also covers streamed body reads through
the shared bounded JSON reader, with a 128 KiB response limit before JSON parsing.
An invalid poll retains the accepted question and checks that same job again;
it does not submit another question. A malformed admission with a usable opaque
ID retains the draft and requests cancellation, including after the context
changes or the workspace closes. A malformed cancellation reply leaves server
cancellation unconfirmed. Bounded HTTP diagnostics and retry delays remain.

Legacy replies may omit optional model, check-time and release metadata. Omitted
admission deadlines retain the existing local display fallback; a supplied invalid
deadline is rejected. Missing metadata never creates a source-check or release
claim. Copy, download and source inspection require a fresh response for the same
job; the existing investigation exporter still applies its own metadata, source
withdrawal and draft-only rules. These consumer checks grant no model, source,
rights, deployment or publication approval.

`app/assistant/` owns the consumer guard, reusing `app/bounded-json.ts`; `tests/`
owns malformed-response, recovery and actual-handler synthetic compatibility
checks. This follows the existing application/test/document responsibility roots
under Directory Rules and accepted ADR-0029. Revert the guard and workspace
integration together to roll back; no store or dependency migration is needed.
Rendered, hosted, provider and real-model acceptance remain separate verification.

## Visitor flexibility and security

Explore is the default: brainstorming, explanations, fiction and follow-ups,
with plain/technical language and brief/expanded reply preferences. Up to two
turns from the same guest are untrusted conversational context. Older context
can be dropped when a conversation gets long, with a visible notice. The current
question is rejected at the context limit rather than silently truncated.

Explore remains ABSTAIN / UNVERIFIED_AI_DISCUSSION with interpretation text,
answer=null and no evidence references. React renders plain text with a visible
unverified label. Sensitive questions are denied before generation. Control
characters, URLs, invented KFM references, repeated phrases and protected precise
locations are withheld. Model text has no tools or authority over accounts,
files, networks, publication or server configuration.

Evidence mode uses the existing governed reader. Factual model selection remains
HELD_UNQUALIFIED. There is no released-knowledge binding in this Node composition,
so real evidence requests return NO_RELEASED_EVIDENCE. When released references
exist they must be rechecked against the same release. A discussion pass does
not turn model output, source capture or uploaded documents into evidence.

The former /api/pc-ai account/admin surface was removed on 2026-10-19.
Guest /api/ai exposes only status and opaque job submit/read/cancel operations.
A random Secure, HttpOnly, SameSite=Strict host-only cookie protects each guest's
jobs. Writes require the exact configured HTTPS origin; arbitrary forwarded
hosts and browser-supplied roles/evidence are not trusted.
