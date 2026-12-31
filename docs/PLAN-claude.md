# Plan: Claude, if you have a key (D17)

Research and design, 2026-12-30. **Steps 1 and 2 were built on 2026-12-31** (D-118, AI-001); 3 and 6 are AI-002 and AI-003. The app stays complete without a key.
Line numbers are those on disk that evening; `stories.ts`, `Film.svelte` and `Program.cs` were still being edited.
**[?]** marks what could not be confirmed. Sources are at the end.

## In short
- **Do first:** let Claude retell a world's great stories. The browser sends one story it has already found, the server asks Claude, code checks the answer, and the film shows it.
- **Without a key** the server answers "nothing better" (204), and the film plays exactly as today. No button, no notice.
- **Key:** whoever runs the app sets it on the server. Visitors don't bring their own.
- **Model:** Claude Sonnet 5.6, as KICKOFF asks for long texts (`docs/KICKOFF.md:106`). About 1.3 cents a story, 4 cents a world. Estimated, not measured.
- **Before the site is public:** the server must find the stories itself. Until then the endpoint is for your own computer and Wi-Fi.
- **Worlds from a wish** ("cold islands, one great empire") need no model at first: filters over a list of known seeds do most of it.

## 1. What a model would improve
Best first, by what a visitor gets against cost and risk.

| | What | Value | Cost, risk | Verdict |
|---|---|---|---|---|
| 1 | Retell the great stories, chapter by chapter | High: the first thing a visitor meets, and today's sentences are plain | ~1.3 c a story; a wrong fact | **Build first** |
| 2 | The tale at a story's end | High: there are 18 stock tales in all (`stories.ts:209` to `604`), so they repeat between worlds | None extra, same request; invention is allowed here | **Build first**, with 1 |
| 3 | The same story as each side tells it | Good for feuds and betrayals. The list of events already does it in short form (`chronicle.ts:78`, `CLAIMS`) | ~1.3 c a telling; bias must not become false fact | Second |
| 4 | A world from a wish | High on the landing page | Tiny; the model only fills in a form | Filters first, model later |
| 5 | Questions ("why did X fall?") | Medium: the app already states causes | ~1 c each; free text on a public site | Later, as fixed buttons |
| 6 | Letters and songs of the time | Nice, but almost all of it would be invented | The check has little to hold on to | Songs perhaps; letters no |
| 7 | Names of eras | Low | A shared link would show other names with and without a key | No |

**I would not** let a model:
- decide, name or change anything in the world, the map or the seed;
- write terrain templates while the app runs. Better worlds come from templates written and reviewed at build time, which stay deterministic (D14);
- chat as a character, or act as an agent with tools. Nothing here needs more than one request with one answer.

### Worlds from a wish
- The engine can be told only one of three archetypes (`engine/src/Chronicler.Worldgen/WorldGenSettings.cs:9`). It has no setting for cold, and "one great empire" is an outcome of history, not a setting.
- An archetype chosen by the visitor would also have to go into every link, or `/w/42` would mean two worlds.
- So **choose a seed, not settings**. A command-line run lists some 200 seeds with what came of them: archetype, share of land, warmth, the largest realm's share, number of realms, wars. A wish is a filter over that list, and the answer is a plain seed. Links and determinism stay as they are.
- Half of this exists: `chronicler batch` writes archetype and land share per seed, and `HistoryReport.cs:65` works out the largest realm.
- Filters work without a key. With one, Claude turns a sentence into the same filters.

## 2. Keeping it truthful

**What is sent.** The story as the app found it: title, hook, chapter titles, years and texts, and the stock tale. No map, no history file, nothing about the visitor. These sentences already say who, where, why and how it ended, and a test guards them (`stories.spec.ts`).

**What comes back.** JSON by schema (structured output): `chapters`, a list of texts, and `tale`. Title, hook, years, places, light and camera stay the app's. The schema can't fix the length of a list or a text, so code checks both.

**What the prompt says**, in a file in the repo:
- You are a chronicler of this world. Retell each chapter in two to four plain sentences.
- Use only names and numbers from the text. Say who did what to whom exactly as it says.
- Add mood, not events. No magic in the chapters.
- The tale starts with "They say". It may hold wonders, and names only from the story.
- Use nothing from existing books, films or games.

**What code checks**, before anyone sees a word:
1. As many chapters as were sent, none empty, none over 320 characters.
2. **Numbers.** Every figure and number word in a chapter ("43%", "half", "third", "decades") stands in that chapter's facts or the hook. The tale is free.
3. **Names.** Every run of capitalised words stands in the story as a whole: "Runur III" passes, "Runur IV" doesn't. A run at the start of a sentence may lose its first word if the facts don't know that word.
4. **Magic.** A short list (magic, curse, witch, dragon, ghost …) is refused in chapters.
5. The tale starts with "They say".

**I tried this check** in a throwaway script on the 15 stories of worlds 1, 5, 7, 21 and 42:
- All 73 of today's chapters pass, so it does not refuse plain truth.
- It caught an invented rider, a wrong number, a ruler who never was, and a curse.
- A retelling written for this plan (by the Opus 5.6 session that wrote it, not by Sonnet through the API) passed. Of six chapters, this is the fourth:
  > *Now:* People near Sobar rise because the country is ruled from too far away. Ankér leads them. Sonshur II is not strong enough to stop them, and they found a realm of their own: Usmir.
  >
  > *Retold:* Then it was Érur's turn to be too far away. Round Sobar people complained of just what Shalsi had once complained of, and Ankér led them as Rerkén had led others. Sonshur II could not stop them. They called their realm Usmir.
- That chapter names Rerkén from chapter one. So names are checked against the whole story, numbers against the chapter.

**What the check can't catch:**
- **Who did it to whom.** "Rerkén is murdered by Shir" passed: both names are real, the event is not.
- Small inventions without names or numbers ("opened its gates").
- An invented name used once, as the first word of a sentence.

Only reading finds these. Step 3 therefore has a person read 30 stories before it is called done.

**When anything fails** (no key, too slow, refused, cut off, check not passed), today's text stays, for the whole story. Never half and half. No second try at first; add one only if step 3 shows many refusals.

**Saying so.** The film shows one small line, "Retold by AI from this world's records". Anthropic's terms ask that users be told not to rely on facts in outputs, and its usage policy asks chat products to say they are AI. This is not a chat, but the line is honest and cheap. (Read through a summary, not word for word. **[?]**)

## 3. Whose key

**A: whoever runs the app sets it on the server. Recommended.**
```
cd engine
dotnet user-secrets set CHRONICLER_ANTHROPIC_KEY <key> --project src/Chronicler.Api
# or an environment variable of the same name
```
- `CLAUDE.md:76` permits exactly this. The browser never sees the key.
- Its own name, not `ANTHROPIC_API_KEY`: many developers have that one set for other tools, and Chronicler would quietly spend their money.
- The SDK looks for other sign-ins by itself. So the code builds a client only if our key is set, and passes it in.
- User secrets are read only in the Development environment, which `launchSettings.json` sets. A host uses the environment variable.
- **The risk is the bill.** Every visitor spends the host's money. Section 4 limits it.

**B: a visitor pastes their own key.** Two ways, both worse:
- *Through our server:* the host could read or log every visitor's key, and visitors have to trust that it doesn't. Anthropic's own advice is not to share a key, and that giving one to a tool gives its developer access to your account.
- *Straight from the browser:* the key lies in the page, open to any script that gets in. Anthropic's docs advise against calling the API from a browser.
- `CLAUDE.md` says "server-side only", so B is **not allowed today**.

Someone with their own key can run the app on their own computer and use A. That is what "plug in a key" would mean.

> **Question for Blake:** Is it enough that whoever runs Chronicler can put in a key, or should visitors of a public site be able to paste their own? (I suggest the first.)

## 4. The endpoint

`POST /api/retell`: one story in; **200** with the retelling, or **204** for "keep what you have". The reason for a 204 goes to the server's log, not to the visitor.

- **Is it available?** The web app doesn't ask. It sends the story when a film starts, and 204 is the answer without a key. No flag, no setting, no nagging. Only a later text box would need a flag, in `/api/health` (`Program.cs:42`).
- **Streaming: no.** The check has to see all of it first. This departs from `KICKOFF.md:318`; record it in DECISIONS.
- **Timing.** The title card already stands for about 10 seconds (`Film.svelte:29` and `:87`). If the retelling arrives by then, the film uses it. If not, the film goes on as today, and the retelling is kept for next time. Nobody waits longer than now. How long an answer takes is unknown **[?]**; step 3 measures it. If most come too late, start the request when the stories are offered.
- **Time-out:** 30 seconds a try, one retry by the SDK. The work goes on if the visitor leaves, as it is already paid for.
- **Cache.** Key: SHA-256 of the facts, the prompt and the model's name. Better than KICKOFF's seed and engine version, since the stories are written in the web app and change without the engine. It also means nobody can slip a false text into someone else's world: other facts, other key.
- **Stored** as one small file each in the user's application data folder, outside the repo. A refused text is stored as an empty file, so it isn't paid for twice. Errors aren't stored. Two requests for the same story share one call.
- **Claude's own prompt cache: no.** It holds for five minutes and would save about a tenth of a cent.
- **Request limits:** 4 KB, at most 8 chapters. The largest of the 15 real stories was 1,492 characters.
- **Spending, two brakes:** at most 200 new stories a day, counted in memory (about $2.60 a day; $9 at worst, if every one hit its size limits). And a **monthly limit on a workspace of its own** in the Claude Console, say $10. The second holds even if our code is wrong. When it is reached, the API answers 400 and the app quietly keeps its texts.
- **Abuse.**
  - *On your own computer:* only JSON is accepted, and CORS lets no foreign page send that, so a web page can't spend your money through `localhost:5080`.
  - *On a public site:* anyone could post any text and have it rewritten on the host's account. The limits cap the money, not the content. **So before it is public, the server must send only stories it found itself** (step 6), and allow each visitor 10 a minute with ASP.NET's built-in limiter.
- **Prompt injection.** The app's own pages send nothing a visitor typed in steps 1 to 4; only a hand-made request could, until step 6. The model has no tools and is told no secrets. Its answer passes schema and check, and Svelte shows it as text, never as HTML. A typed wish may only return values from fixed lists, so the worst it can do is choose another world.
- **Logs:** model, tokens, seconds, and why a text was refused. Never the key, headers or full requests.

**The SDK, not plain HttpClient.** Package `Anthropic`, 13.25.0 today.
- A plain call is some 40 lines. The SDK adds retries that heed `retry-after`, typed errors, the schema from a C# class, and API versions kept up to date.
- It was already chosen (`KICKOFF.md:106`, `DECISIONS.md:26`). It costs one direct package and three indirect ones, on the server only.
- DECISIONS calls it MIT; the package itself says **Apache-2.0**. Correct that when adding it to `THIRD_PARTY_NOTICES.md`.

**The request:** `claude-sonnet-5-6`, effort `low` to start, at most 4,000 tokens out. Thinking can't be turned off on this model and counts as output. Read the answer only if `stop_reason` is `end_turn`; `refusal`, `max_tokens` and `schema_enforcement_failed` all mean 204. The API can pass refused requests to another model; we don't need that, our fallback is the present text.

## 5. What it costs
**Measured:** 15 stories from 5 worlds. As JSON they are 1,231 characters on average and 1,492 at most. Their text is 931 characters. The trial retelling was 1.43 times as long as the original.

**Assumed [?]:** 3 characters a token (newer models use some 30% more tokens than older ones, and invented names are dear); 800 tokens of instructions; 200 for the schema; 500 of thinking. `count_tokens` will tell, but it needs a key.

| One story | Tokens |
|---|---|
| In: 1,231 / 3 = 410 facts + 800 + 200 | ~1,400 |
| Out: (931 × 1.43 + 150 for JSON) / 3 = 500, + 500 thinking | ~1,000 |

| Model | $ per million, in / out | One story | One world (3 stories) | 1,000 visitors, each a new world, all 3 stories |
|---|---|---|---|---|
| **Sonnet 5.6** (recommended) | 2.00 / 10.00 | 0.0028 + 0.0100 = **$0.0128** | **$0.038** | **$38.40** |
| Haiku 5.5 (cheaper) | 0.10 / 0.50 | 0.00014 + 0.0005 = **$0.00064** | **$0.0019** | **$1.92** |
| Opus 5.6 (dearer, to compare) | 4.00 / 20.00 | 0.0056 + 0.0200 = $0.0256 | $0.077 | $76.80 |

- 1,000 visitors who each play **one** story: Sonnet $12.80, Haiku $0.64.
- 1,000 visitors who follow links to the **same 50 worlds**: 50 × $0.038 = $1.92 with Sonnet, because of the cache.
- "Forge a World" picks among four billion seeds, so there the cache hardly ever helps.
- With the daily limit of 200, Sonnet can't pass about $80 in a typical month. The Console limit can be set lower.
- Haiku is 20 times cheaper. Whether its prose is good enough is a matter of reading (step 3), not of price. Opus 5.6 also requires that Anthropic keep requests for 30 days; Sonnet and Haiku don't.

## 6. Build plan
Every test below runs without a key and without a network.

**Step 1. The server can retell a story.** Smallest useful piece.
- *Files:* `engine/src/Chronicler.Api/Storyteller.cs` (check, cache, daily limit, the call), `retell.md` beside it (the prompt, embedded), `Program.cs` (one endpoint), `Chronicler.Api.csproj` (package, user secrets id), `engine/Directory.Packages.props`, a new `engine/tests/Chronicler.Api.Tests` and its line in `Chronicler.slnx`, `README.md` (three lines), `THIRD_PARTY_NOTICES.md`, `docs/DECISIONS.md`.
- *Shape:* `Storyteller` is handed the call to Claude as a plain function. The tests hand it one that returns a fixed text. No interface.
- *Done when:* without a key the endpoint answers 204 and starts no client; world output and goldens are unchanged; one log line at start says whether Claude is on.
- *Tests:* a story's own text passes its own check · an invented name, a wrong ruler number, a wrong number, magic in a chapter, a missing chapter and an overlong one are each refused · the same story twice calls once, also when both come at once · a refused text isn't asked for again, an error is · the 201st story of a day gets 204 · too large a request is turned away.

**Step 2. The film uses it.**
- *Files:* `web/src/lib/data/stories.ts` (`retell(story)`: sends it, returns the story with new texts, or null), `web/src/lib/Film.svelte` (use it if it comes before the first chapter; the line about AI), `stories.spec.ts`.
- *Done when:* with 204, an error or a late answer, the film is what it is today; years, places and light never change; a phone shows the longest text without scrolling.
- *Tests:* `fetch` stubbed with 200, 204, 500 and a wrong number of chapters: the first gives new texts with the old years and cells, the others give null.

**Step 3. Read before believing.** The only step that needs a key.
- *What:* the 15 stories above with Sonnet and Haiku, then 15 more with the better one. About 40 cents in all by the estimate above. Note tokens, seconds, how many the check refused, and every false fact a reader finds.
- *Files:* the prompt, the model's name, `docs/DECISIONS.md`.
- *Done when:* no false "who did what to whom" in 30 stories, the check refuses fewer than 1 in 10, and Blake likes the prose better than today's. If not, change prompt, effort or model and read again, or drop it. Any false passage a rule could catch becomes a test in step 1's project.

**Step 4. Told by each side.**
- *Files:* `Storyteller.cs`, `retell.md`, `stories.ts` (which realm tells it), `Film.svelte` (at the end: "As they tell it in Siren").
- *Done when:* offered only for stories of two realms, and only if this film was itself retold, so nobody without a key sees it. A telling may judge and boast; the same check holds.
- *Tests:* the teller is one of the story's realms, else refused · each side is stored apart · without a retelling there is no button.

**Step 5. A world to your wish, first without Claude.**
- *Files:* `engine/src/Chronicler.Cli` (a command that writes the list), `web/static/worlds.json`, `web/src/lib/data/wish.ts` and its spec, `web/src/routes/+page.svelte`.
- *Done when:* "Islands · cold · one great empire" opens a fitting seed at `/w/<seed>`; the list names its engine version, and the filters hide when it isn't the current one.
- *Cost:* about five seconds of history a world by the notes in D-092, so 200 worlds take some 17 minutes at each engine version. Better once D14 has brought more kinds of world.
- *Tests:* each filter picks only fitting worlds; filters that together fit none are relaxed in a fixed order.
- *With a key, if Blake still wants it:* a text box. Claude returns only filter values (Haiku, about 0.02 cents), and the box shows only if `/api/health` says so. Tests feed fixed answers, hostile ones included.

**Step 6. Before the site is public** (with OPS-002, `docs/BACKLOG.md:212`).
- *What:* the stories are found in the engine, in `Chronicler.Narrative`, which is there and empty. `GET /api/worlds/{seed}/stories` serves them, the web only shows them, and the request becomes `POST /api/worlds/{seed}/stories/{number}/retell` with no text in it.
- *Why not now:* `stories.ts` is 625 lines, new, and still changing (D3). Moving it now would mean writing it twice.
- *Files:* `engine/src/Chronicler.Narrative`, its tests, `Program.cs`, `Storyteller.cs`, `stories.ts` (mostly deleted), `Timeline.svelte:67`.
- *Done when:* the engine gives the same stories as the web did for ten seeds; no endpoint sends a visitor's text to Claude as facts; each visitor has a limit.
- *Tests:* golden stories for three seeds · an unknown story number is 404 · the 11th request in a minute is 429, and the film plays on.

After that, perhaps: fixed questions on a realm's card ("Why did it fall?"), answered from its list of events.

## 7. Not confirmed
- Token counts, how long an answer takes, how often the check refuses, how good the prose is: all need a key.
- The C# calls were read in the docs, not compiled.
- Terms and usage policy were read through a summary. Neither the terms nor the pages I found say anything about visitors bringing their own key.

## Sources
- Models, limits, thinking, structured output, C# SDK: the `claude-api` skill (prices cached 2026-12-10).
- Prices, checked today: https://platform.claude.com/docs/en/about-claude/pricing
- Spending limits: https://platform.claude.com/docs/en/api/rate-limits and https://platform.claude.com/docs/en/manage-claude/workspaces
- Schema rules: https://platform.claude.com/docs/en/build-with-claude/structured-outputs/schema-rules
- C# SDK: https://platform.claude.com/docs/en/cli-sdks-libraries/sdks/csharp and https://www.nuget.org/packages/Anthropic
- Keys: https://platform.claude.com/docs/en/manage-claude/api-keys and https://support.claude.com/en/articles/9767949-api-key-best-practices-keep-your-keys-safe-and-secure
- Terms: https://www.anthropic.com/legal/commercial-terms and https://www.anthropic.com/legal/aup
- Data kept: https://platform.claude.com/docs/en/manage-claude/api-and-data-retention
