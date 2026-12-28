# Public hosted AI: discussion and released evidence

For a factual claim, follow the source reference and verify its edition. A discussion or a job completion message cannot approve data. For owner-local model evaluation see [private Qwen acceptance](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/fcc5df777150e40430b7570833297a6c00fb1141/docs/runbooks/local-qwen-acceptance.md).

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
- The weather right now. The note links `/today`, which has it, for the county in question.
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

## Open conversation and selected-context repair — 2026-10-22

**Implementation candidate; publication and live model acceptance NEEDS
VERIFICATION.** This section supersedes the narrower definition exception below.
The owner requested ordinary conversation beyond KFM and reported that the
assistant denied its own suggested archaeology definition. The screenshot also
shows a Kansas story request denied with a thermal detection selected.

Ask now admits general conversation without a topic allowlist. Science, history,
programming, brainstorming and fiction are valid discussion topics. Admission
checks distinguish explicit protected-data/host-access requests from topic words;
source warning text such as “not safety or emergency guidance” is data, not a
request for emergency advice. These bounded expressions are an admission aid,
not a complete intent classifier or a host-security boundary.

A recognized standalone definition omits the selected record and layer identifiers
before resolving context, even if a record or search filter is present. The
original question reaches the model. A derived search-term prefix cannot block
that same definition; unrelated search terms retain their own checks. The
sanitized context has its own conversation partition, so selected-record history
is not inherited. Arbitrary contextual questions still use source resolution,
protected-data/precision gates and source-withdrawal rechecks. Evidence mode
retains its existing stricter checks and released-record reader.

The public prompt explicitly permits general topics, labels fiction and separates
general knowledge from recorded map facts. Current context does **not** include
viewport bounds or camera coordinates; the model must disclose that gap rather
than claim a story describes the exact visible area. This correction does not add
viewport extraction. The composer invites broader questions and no longer offers
a fixed sensitive-topic retry as the refusal message.

Discussion remains `ABSTAIN / UNVERIFIED_AI_DISCUSSION`, with `answer: null` and
no EvidenceRefs. This is a generated-discussion label, not a refusal to converse.
Plain-text rendering, output qualification, source checks, anonymous job ownership,
same-origin writes, signed remote transport, bounded queues and rate limits remain.
Inference has no tools, shell, file/network operations or administrative action
path. The change does not install software or alter the paired PC, gateway,
model/profile, credentials, hosting settings, source assets or release decisions.

Three regression groups fail against the pinned original application source
`efb0bee19d7d6f7fb493e17bf695031b278ac681`: the thermal-selection story/definition,
broader ordinary topics, and definitions with an unrelated record/filter. Focused
corrected-source tests pass. Full validation and exact-head CI belong to the PR;
synthetic admission tests do not prove actual model answer quality or public
publication. Rollback restores this focused application/test/documentation change
and its generated receipt together; no stored-data migration is required.


## General-definition repair — 2026-10-21 Central / 2026-10-22 UTC

Live inspection observed application `urdng3v1vk` reporting Published source
`00e59603e6012c144fcb7dbf1119f6b0e6ea29a4` and provider `home-ollama`,
model `qwen3.5:4b`, online and ready. A logged-out visitor received a complete
ordinary discussion reply. This establishes one functional remote request, not
physical-host/GPU attestation or continuous availability. The inspected hosted
target `7f23ef9f57e8f9c8fc0202629411edbacfefb998` has identical AI handler,
adapter, composer and legacy sensitivity code to that published source.

The concept-only question “What is an archaeological site? Explain the general
concept only, without identifying or locating any real sites.” was denied live.
The same failure was reproduced locally before this correction. The public
handler treated a topic name as a sensitive-record request before inference.

`server/public-discussion-scope.mjs` now recognizes a closed vocabulary of
whole-question definitions: archaeology/archaeological sites, rare species,
critical infrastructure, DNA, GPS and geographic coordinates/latitude/longitude.
Only Ask/discussion mode, without a selected record or place/date filter and
with a search term derived from that question, may use this path. It sends a
fixed server-owned general-education question to the same configured provider.
Only a bounded set of complete question forms/qualifiers is accepted; arbitrary
questions or an “educational” disclaimer are not a policy override. This is a
focused repair, not a general-purpose intent classifier or broad policy waiver.

Sensitive context and all other questions retain the existing gates. Evidence
mode, source withdrawal checks, precise-location/link/repetition output checks,
guest ownership, rate limits, cancellation and signed remote transport remain
authoritative. Definitions remain `ABSTAIN / UNVERIFIED_AI_DISCUSSION` with
`answer: null` and no EvidenceRefs; they are useful labeled discussion, not
governed factual answers. The composer explains restricted requests and gives a
general-question example instead of an unexplained policy refusal.

The second-PC gateway/worker, model weights/tag/profile, credentials, GoDaddy
settings, DNS and BARTA implementation are unchanged. BARTA's separate PR #26
was still an unmerged draft at inspection, with real pairing/deployment
unfinished; its live helper reported unavailable. No cause connecting that
unfinished work to KFM's definition-policy defect was established.

Regression coverage includes the live question, ordinary definitions, appended
instructions, real-site/precise-location requests, evidence mode, record/filter
scope, sensitive context, unsafe model output and source withdrawal. Full build,
type, suite and exact-head CI outcomes belong to the repair PR. Deployment and
repeating the same question on the published revision are separate acceptance
steps. The cloud browser lacked WebGL2, so its map fallback is not evidence of a
production map regression. Roll back only these application files and redeploy;
there is no PC, credential, model or stored-data migration.

The initial CI run also exposed an unchanged wind-geometry test's wall-clock
dependency: the renderer lowers particle density when a frame exceeds its CPU
budget, while the geometry test asserted a minimum density using real runner
time. A simulated expensive clock reproduces that assertion failure. The test
now controls CPU time separately from animation time, retains the geometry
assertions, and explicitly checks density reduction and recovery. No production
wind code or frame budget is changed, and no check is skipped or weakened.

> Current composition — 2026-10-21: public chat uses the paired home-Ollama
> provider only. The embedded GoDaddy Qwen/ONNX runtime, installation manifest,
> local generation and qualification tools, startup probe switches and dedicated
> qualification workflows have been removed from this composition. Missing,
> unknown or retired provider selections fail closed. See
> [home inference](home-ollama-inference.md) for the current settings and rollback.
> The records below describe historical implementations; their installation,
> activation and rollback instructions do not apply to this composition. Shared
> prompt, sensitivity, continuation, guest-job and evidence checks remain active.
>
> This source cleanup does not remove GoDaddy private-storage caches. File Manager
> was read-only during inspection. It does not alter the installed home gateway,
> worker, Ollama, model, profiles, credentials or hosting settings.

Memory fit (2026-10-19): the [memory-fit candidate](hosted-qwen-memory-fit-20261019.md)
serves a derived Qwen3-0.6B INT8 model with a sliced output layer and external
weights, and lowers input context to 1,024 tokens and expanded replies to 256 tokens.
It supersedes the 2,048/768 limits described below.

Current candidate (2026-10-18): the active model implementation is Qwen3-0.6B
INT8. See [Hosted Qwen preview candidate](hosted-qwen-preview-20261018.md) for
its exact identity, memory bounds and LIMITED quality screen. The SmolLM2
model, cache and qualification statements below are historical checkpoints,
not current Qwen acceptance. Public publication remains ON HOLD.

The subsequent [reply/dependency candidate](hosted-qwen-quality-20261018.md)
adds bounded 2,048-token chunked input, 768-token expanded replies and a local
Braces mitigation. Its general answer-quality screen remains LIMITED; the
earlier limits and qualification records below are historical checkpoints.

GoDaddy Preview startup follow-up (2026-10-17): the dashboard was running
`npm run dev`, which launched Vite on port 5173 and failed with EACCES. The
standalone Node composition now makes that command build and start the same
production server as Publish, using the existing validated `PORT` handling.
Local hot-reload development remains available through `npm run dev:local`.
This also makes Preview run the same explicit AI startup switches as Publish.
The core delivery workflow checks the actual preview command on an assigned
port and verifies that the hosted AI route and guest interface are present.
No model, inference limit, domain, database or credential change is involved.
Local verification passed: production build, TypeScript, 43 focused AI tests,
15 real HTTP checks against `PORT=5184 npm run dev`, and the two built AI/account
HTTP suites. An initial cross-session HTTP attempt could not reach the local
listener; the same-session startup-and-test replay passed. Actual GoDaddy
activation and public browser acceptance remain to be verified for this follow-up.

Status: SmolLM2-360M q4 passes the four-task CI screen and actual GoDaddy v2
conversation acceptance at 8096f439c85cfc3ceda997031e14734a61554a43. All four
hosted replies completed without an output limit or memory-guard trip.
Guest browser checks must also be recorded with each activation.
Public publication is a separate owner decision.

## Provider selection — 2026-10-19

`KFM_AI_PROVIDER` chooses exactly one generation provider per process. If it is
unset or `hosted-qwen3`, the server runs the embedded model described below.
`home-ollama` sends discussions to the owner's home inference gateway instead,
and never starts the embedded model process. An unknown value or an invalid
home configuration leaves chat `HOSTED_AI_NOT_CONFIGURED`; nothing falls back.
Guest jobs, budgets, evidence and context rechecks, and output qualification
are the same for both. `/api/ai/status` reports availability only; it does not name
the provider or the model. See
[home Ollama inference](home-ollama-inference.md) for activation, gates and rollback.

## Model and execution

The single identity in server/embedded-ai-model.json is
HuggingFaceTB/SmolLM2-360M-Instruct, Apache-2.0, revision
a10cc1512eabd3dde888204e902eca88bddb4951. Its seven files have pinned byte sizes
and SHA-256 hashes. The q4 ONNX file is 387,943,246 bytes; SHA-256 is
a4ffda96e65beafc6f6cef0cbcf9fdc1cbdd79c230906bf3897d190547c7a596.
Publisher: https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct/tree/a10cc1512eabd3dde888204e902eca88bddb4951

The installer verifies downloads into owner-only directories and files under
/private/kfm-embedded-smollm2-360m-q4-wasm-20261016/model. The runtime rehashes
them before loading. Inference uses locked single-thread ONNX Runtime Web
WebAssembly inside a Node worker, without native addons, Ollama daemons,
subprocesses, extra ports, PC inference or paid inference services. Model files
are downloaded from the pinned publisher only during explicit installation;
questions and replies are never sent to an inference provider.

The selected server-owned profile is concise-sampled-v1: temperature 0.2,
top-k 40, repetition penalty 1.15, no repeated three-token sequences and a
prompt-derived deterministic seed. Browser input cannot set model identity,
paths, decoding parameters or profiles. The internal baseline/greedy profiles
are comparison controls, not additional models or visitor options.

## Visitor flexibility and security

Explore is the default: brainstorming, explanations, fiction and follow-ups,
with plain/technical language and brief/expanded reply preferences. Up to two
turns from the same guest are untrusted conversational context. Older context
can be dropped to fit 512 input tokens, with a visible notice. The current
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

The former /api/pc-ai account/admin surface was removed on 2026-10-19 ([pc-inference.md](pc-inference.md)).
Guest /api/ai exposes only status and opaque job submit/read/cancel operations.
A random Secure, HttpOnly, SameSite=Strict host-only cookie protects each guest's
jobs. Writes require the exact configured HTTPS origin; arbitrary forwarded
hosts and browser-supplied roles/evidence are not trusted.

## Resource and privacy bounds

One worker and one inference run at a time; at most three active/waiting jobs,
one per guest. Limits remain ten guest and thirty whole-process submissions per
hour, including cookie resets. These counters are process-local; scaling to
multiple replicas requires shared admission control and renewed qualification.

Source and evidence reads use a separate process-local buffer: two actual
resolver operations may run and eight may wait for at most one second. A caller
timeout does not release an actual operation's slot before it settles. At most
two result reads per guest and ten per process may remain pending, including
waiters sharing one check. Result polling is limited to sixty reads per guest
and three hundred per process per rolling minute; cookie resets cannot reset
the shared budget. Status and cancellation remain accessible during pressure.
Excess reads return HTTP429 with `AI_READ_BUSY` or `AI_READ_RATE_LIMIT` and
`Retry-After`; they return no unchecked answer or context. The client retains
the accepted job and draft, honors bounded retry delays, and never resubmits a
question to retry its status. Temporary read pressure is not source withdrawal.

Overlapping reads of one job share one fresh check. A later read always checks
again: no successful-result TTL bypasses source changes, and verified withdrawal
remains irreversible. These controls include preparation, pre-inference checks
and result reads, without changing source geometry, native values or detail.
They bound work within one process, not the number of replicas or all HTTP
traffic; hung resolvers retain their two slots and fail closed until settlement.
They do not qualify model accuracy or grant publication authority.

Guest capability expires after one hour. Questions, replies and context expire
after fifteen minutes; cleanup runs every thirty seconds. No visitor prompts,
answers, cookies or credentials are logged. Questions/output are at most 4,096
bytes; request body is at most 8 KiB with a five-second read deadline.
Evidence lookup is eight seconds. Evidence jobs expire after ninety seconds.
Discussion jobs have a bounded 810-second admission lifetime including queue
wait; once started, each run has at most 270 seconds. The three-job capacity,
single inference worker, generation watchdog and 15-minute retention stay fixed.

Model load is at most ninety seconds; inference has a 255-second parent
watchdog. Brief replies allow 160 tokens and 120 seconds; More detail replies
allow 384 tokens and 240 seconds between-token generation time. More detail is
the UI default. Limit notices and same-context continuation are shown. Completed
replies include a safe next-step question. Selected subsurface questions return
a deterministic server source summary with explicit unknowns, without factual
model generation or evidence promotion. These budgets cannot guarantee a
complete or correct model reply; the 512-token input-context limit remains.
The model runs in its own forked Node process, not a worker thread inside the
web server. It receives only PATH/HOME/TMPDIR/LANG/NODE_ENV and proxy settings
(no database, OAuth or session secrets), a 256 MiB JS heap and one WASM thread,
and sets its Linux `oom_score_adj` to 1000 so the kernel reclaims it before the
web server. It exits when the web server exits. The model process's own RSS is
sampled every 100 ms from `/proc`; exceeding `HOSTED_LIMITS.maximumRssBytes`
stops it without automatic retry. WASM memory is outside the JS heap and may
grow between samples. The guard is an application budget, not an OS-enforced
allocation or a verified GoDaddy quota. If the host kills the model first, the
Explorer keeps serving, chat reports unavailable until the next restart, and
the operator log records `MODEL_UNAVAILABLE:MODEL_PROCESS_KILLED`. Previously
the model shared the web server's process, so a host out-of-memory kill took
the whole site down and GoDaddy answered 503 until restart.

Published observation (2026-10-19, app `urdng3v1vk`, Web Hosting Plus Launch):
the OS killed Qwen3-0.6B during load and the Publish log recorded
`[KFM hosted AI] MODEL_UNAVAILABLE:MODEL_PROCESS_KILLED`. The Explorer kept
serving. `KFM_HOSTED_AI=0` is now set on the Publish secrets and live
`/api/ai/status` reports `HOSTED_AI_NOT_CONFIGURED`. Preview keeps
`KFM_HOSTED_AI` on and loads the model; that does not establish Published
capacity. `KFM_NODE_STARTUP … outcome UNREACHABLE errorCode EACCES` is GoDaddy's
loopback sandbox, not a failed start; the healthy Preview logs it too.

KFM_HOSTED_AI_RESOURCE_PROBE=1 prints one owner-only startup record with Node's
constrainedMemory(), availableMemory() and process RSS. It allocates no test
buffers, reads no secrets or files, loads no model and adds no public route.
Zero/invalid/failed readings become null, never unlimited capacity. The hosted
observation did not reveal a per-app OS constraint. Host-reported free memory
does not establish a dedicated app quota; provider/shared limits remain unknown.
Reference: https://nodejs.org/docs/latest-v22.x/api/process.html#processconstrainedmemory

## Qualification evidence

CI 38954023188 at cb6c77e618f229e5faebf0b5f6dec9a6d9a1c1c2 passed installation
and all four checks with the selected profile: a short greeting, polite map
rewrite, child drawing with a blue marker, and the same child's red-paper-kite
follow-up. All four replies completed, taking about 10–29 seconds each; sampled
discussion peak RSS was about 1.79 GiB. Eleven focused local tests also passed.
This is a small screen, not general correctness or a performance guarantee.

The integrated branch at 57df03d9b944e7f7df84a7b11bb403f32fd3101b also passed
CI 38954903912: 49 targeted tests, production build, TypeScript, two built HTTP
test suites, verified installation and the same four selected-profile checks.
Actual hosted acceptance at cb6c77e returned LIMITED after explicit 0/1 flags
isolated the test. The existing receipt's bounded report confirmed
DISCUSSION_OUTPUT_UNQUALIFIED: greeting/rewrite/story passed in about 21/16/31
seconds, and the follow-up hit its 35-second soft cutoff. Sampled memory stayed
under the 2 GiB guard. This is a latency hold, not an observed memory failure.
The v2 check uses the same model/decoding, allows a 60-second soft cutoff with
a 75-second parent watchdog, and writes a fresh receipt rather than overwriting
v1. The ninety-second job deadline, cancellation, queue and rate bounds remain.
The earlier diagnostic head a2b3ced also passed all 50 targeted tests, build, types,
two HTTP suites, the selected model screen and the existing core-repair checks.

CI 38956673726 at 8096f439c85cfc3ceda997031e14734a61554a43 passed all 50
targeted tests, production build, TypeScript, two built HTTP test suites and
the v2 four-task model screen. GoDaddy Preview built that exact source Healthy
and its fresh v2 receipt reported HOSTED_DISCUSSION_PASS with all four tasks
qualified and complete. The 2 GiB guard remained in force. This confirms the
bounded hosted screen, not general factual accuracy or unlimited provider
capacity. Browser activation/acceptance is recorded in the follow-up PR.

With KFM_HOSTED_AI_ACCEPTANCE=1 and guest chat explicitly 0, startup can report
the already-created synthetic receipt as KFM_HOSTED_CHAT_CHECK instead of
rerunning or overwriting it. This reads one owner-only regular receipt file
with O_NOFOLLOW and a 64 KiB bound. Only fixed status/reason codes, timings,
RSS/limit numbers and per-task booleans are logged; prompt/reply text, source
paths/hashes and account data are omitted. No new public route is added.

The 135M model and 360M uint8 candidate had material instruction-following
failures. The pinned 360M q4 reference improved rewrites and continuity but still
invented a town name in a summary and missed some formatting instructions.
The selected WASM profile was screened directly; native CI reference behavior
is not used as proof of GoDaddy compatibility.

Regression tests accept a quoted single-sentence greeting and girl/boy as child
synonyms, while rejecting an unchanged imperative, two-sentence greeting and
follow-up missing the kite. The longer CPU cutoff permits a complete follow-up;
it does not weaken the four requested tasks or input/output security gates.

## Private activation and rollback

Use explicit 0/1 flag values: removed flags remained observable after a saved
GoDaddy restart during testing. Do not rely on deleting a flag to disable it.
When replacing an existing flag through GoDaddy's UI, delete and save it first,
then add the same name with its new 0/1 value and save again. Deleting and
re-adding the same name in one save removed the new value during this rollout.
This procedure applies to these known non-secret flags, not account credentials.

1. On the private Preview source, set KFM_HOSTED_AI=0,
   KFM_HOSTED_AI_ACCEPTANCE=0, KFM_HOSTED_AI_RESOURCE_PROBE=0 and
   KFM_EMBEDDED_AI_PROBE=1; restart and verify SYNTHETIC_INFERENCE_PASS in the
   owner-only log. Installation is one-shot and refuses overwriting files.
2. Set KFM_EMBEDDED_AI_PROBE=0 and KFM_HOSTED_AI_ACCEPTANCE=1, keeping
   KFM_HOSTED_AI=0; restart and verify HOSTED_DISCUSSION_PASS. Four fixed
   synthetic tasks save a private receipt under
   /private/kfm-hosted-smollm2-360m-q4-chat-20261016-v2-concise-sampled-v1.
   No fixture route or real KFM/user data is used. Acceptance stops its worker.
3. Set KFM_HOSTED_AI_ACCEPTANCE=0, then KFM_HOSTED_AI=1 for ordinary guest chat.
   Keep the other probe flags at 0. After the final build finishes, restart
   Preview explicitly before opening chat. A clean restart recovered a failed
   first model startup after deployment during this rollout; automatic model
   retries remain disabled. Verify logged-out discussion and follow-up in the
   browser before public activation.

KFM_HOSTED_AI_ORIGIN must be exactly https://kansasfrontiermatrix.com or the
private preview origin https://urdng3v1vk.preview.c38.airoapp.ai. The earlier
preview origin https://q9r9beo47t.preview.c38.airoapp.ai belongs to a deleted
app and returns 404.
VINEXT_TRUSTED_HOSTS must be that exact hostname without scheme/path.
Do not wildcard hosts, weaken the origin guard, or copy Publish account secrets
into Preview. GoDaddy's owner protection for Preview remains in place; KFM chat
needs no application account.

The CPU timing follow-up is based on owner head
faa5b31c506e2fbb6a8d5b824281bc2127b8af69 (merged PR 5210) and preserves its
private resource diagnostic. Rollback sets all AI/probe flags to 0, restores
that exact source with the prior 35/45-second v1 limits and restarts Preview.
Earlier source e648e51e1dda3731c5f8d77cd1518507979b51c1 and the prior 135M
weights remain available if the owner chooses that model as a fallback.
No database migration, subscription change or public activation is performed
by qualification.

## Evidence search independent of generation — 2026-10-17

The follow-up based on `e3c8175884c844fbd917155b24424de69dddb507` separates
deterministic evidence discovery from the discussion worker. Previously a
model that was unavailable stopped evidence results, and a running discussion
held another guest's evidence search in the inference queue even though that
search never called the model.

The configured status response now includes `evidenceSearchAvailable: true`.
This means the bounded search route is available, not that a release or matching
records exist. Disabled runtime status explicitly returns false. The UI enables
Find evidence only with that explicit capability and keeps discussion dependent
on model readiness. A draft survives switching modes. Search links still carry
`ABSTAIN / EVIDENCE_MODEL_UNQUALIFIED`; they are discovery results, not a
model-selected factual answer.

Search retains the same shared admission limits, guest ownership, deadlines,
sensitivity check, packet validation and release rechecks before return and on
every later read. It returns a job without awaiting the second release read,
does not wait for the discussion worker, and never restores a cancelled or
expired result. There is no new data binding, evidence admission, model download,
model execution, resource-limit change or hosted activation in this change.

Validation: 43 focused local tests passed across assistant status, public chat,
model lifecycle, synthetic acceptance logic and PC account/worker boundaries on
Node 24.19.0. The final UI-copy adjustment was followed by 18 passing affected
tests. The two new availability/queue regressions failed before the fix. These
use synthetic evidence and mocked model calls; they do not qualify actual model
quality or prove hosted records. Full production build, Node 22 hosted replay,
changed-UI browser acceptance and independent review remain NOT_RUN.

Rollback: revert this follow-up's code and documentation together. The status
field is additive and the UI fails closed against an older server without it.
No migration or persistent-data rewrite is required. The prioritized remaining
work is in [the AI usefulness review](ai-usefulness-review-20261017.md).


### 2026-10-17: source summaries during model outages

Selected Underground sample summaries resolve the original public source on the
server and remain available when inference is offline. The UI labels this path
“Source summary available” and does not imply the model is ready. General
Explore discussion still requires a ready model; configured-origin, source,
policy, integrity, ownership and correction checks remain unchanged.

Model startup/termination writes fixed allowlisted codes to operator logs so
load, memory, identity and module failures can be distinguished. Public status
still exposes only readiness; no prompts, error messages, paths or stacks are
logged or returned by this diagnostic. The existing model, resource limits,
private files and no-automatic-retry behavior are unchanged. This diagnostic
is not proof that a hosted model has recovered; preview inference must pass
before publication.

### Continuation is conditional, not guaranteed completion

Final preview testing found that the 360M model could repeat an earlier reply
and reach its resource limit again instead of completing it. Larger budgets
therefore do not establish complete answers. An explicit continuation whose
four-word phrases mostly repeat its previous reply (at least 75%, with both
replies at least 24 words) is withheld with `MODEL_CONTINUATION_REPEATED` and a
narrower-question/source-record suggestion. It is not appended as useful history
and does not offer another automatic continuation. New detail sharing ordinary
subject words remains eligible. This heuristic does not prove answer quality,
completion or accuracy. Model replacement or runtime changes require separate
qualification; this patch changes neither. Publication remains held pending the
actual acceptance outcome and the unchanged dependency-audit disposition.
