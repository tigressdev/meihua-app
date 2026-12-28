# Meihua · STATUS

Updated 2026-12-24: see "Onda offline e aprendizagem" at the end, which replaces anything older here about offline use, progress, documentary images, audio and tests. History below, from 2026-12-20. Phases 1 (vertical slice), 2 (dictionary, Hanzi lab, radicals, pronunciation, writing), 3 (itinerary, passport, discovery, culture) and 4 (Helen's complement `meihua-complemento-fase4`: five-macro navigation, city highlights, travel mode, culture articles, audio gate, local song media) are complete and run locally. 14 of Helen's 36 illustrations (all 11 cities) are mapped and shown. Nothing has been deployed, pushed or published. No images, audio, translations, Chinese or respellings were generated.

## How to run

```sh
npm install
npm run dev            # verifies the kit checksums, copies kit/data to public/content, starts Vite
npm run build          # same check, then typecheck + production build in dist/ (Vercel-compatible static)
npm run preview        # serves dist/ on http://localhost:4173
```

Checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run e2e` (needs `npm run preview` running and a Chrome binary; set `CHROME_PATH` on Windows, e.g. `C:\Program Files\Google\Chrome\Application\chrome.exe`), `python kit/tools/validate.py`.

## Source integrity

- `extension/` is Helen's phase-4 complement (`4.0-complement-1`, base kit 1.0), copied unchanged. The sync script verifies its manifest checksums and `baseVersion` too, then merges it as a versioned overlay: new dictionary entries (W1015–W1027, E0201–E0232) and audio jobs are added by ID (any ID, surface or metadata collision stops the build), ui-extension keys are added (collision stops the build), and its other files are copied as supplied. `extension/tools/validate_extension.py` passes.
- `kit/` is the delivered Meihua-Toolkit-v1, unchanged. `scripts/sync-content.mjs` re-hashes all 33 files against `kit/manifest.json` before every dev/build run and refuses to continue on any mismatch.
- The app only reads copies in `public/content/` (generated, git-ignored). Translations, respellings and notes are displayed verbatim. No content was rewritten.

## Completed (phase 1)

- Zod schemas for every content contract (`src/content/schemas.ts`) and a read-only adapter (`src/content/store.ts`) that joins strictly by ID and builds a review report for unresolved data. Content is fetched as plain text, parsed, validated and never rendered as HTML.
- Failed network, bad JSON and schema errors show a trilingual recoverable error with retry.
- Shell: editorial top bar (brand, search, travel shortcut, language), collapsible side navigation (drawer under 860 px), skip link, visible focus, 44 px targets, reduced motion, light theme only, local fonts (Belleza, Marcellus, Jost, Parisienne, Noto Sans SC, LXGW WenKai via npm, OFL).
- PT / EN / zh-CN interface from `data/ui.json`. PT shows `guide.pt-BR`, EN shows `guide.en`, zh-CN shows Chinese only with an optional PT or EN reading help selector. Language choice persists and never changes the current route.
- `internal.pinyin`, syllable keys and rule names never reach the UI, search, ARIA labels or answers (checked in unit and browser tests). Since phase 4 they are also stripped from the public payload: `public/content/*.json` carries no `internal`, no `sandhiHints`, no syllable keys, and the build fails if a tone-numbered syllable appears in any public file.
- Tone drawings from `tones.json` pitch levels, one cell per glyph so they stay aligned when a line wraps. Lexical tones only; a non-final third tone is drawn as the low half-third. The 3 + 3 → 2 + 3 view appears only for two-syllable words, behind a disclosure. `sandhiHints` are never displayed.
- **Slice 1**: Song excerpt (一剪梅, two lines) → 北风 → 北京 → 南京 → 北京南站 (graph path 2, with previous/next stepper) → "Voltar à música" returns to line 2, focused and marked current.
- **Slice 2**: 梅 → 每 → 海 → 上海, each hop justified by data (`graph.components` edge, then `graph.occurrences`). Also listed on the Routes page with all 8 `graph.paths`.
- Character card: strokes, index radical (Kangxi glyph, ID, forms) shown separately from visible parts; components without a lesson open an occurrence page, never a broken link. Occurrences labelled as spelling matches. Variants shown as linked curiosities only. Notes shown as editorial notes.
- Travel contexts: 11-stop itinerary as an accessible text list (no dates, no bookings), city pages with links and return; 15 scenes with full-screen "Mostrar ao atendente" cards; culture topics in file order.
- Personal examples (E0012, E0197) and the allergy example (E0150) are excluded from all automatic lists.
- Art: every image is a calm opal placeholder with the manifest alt text until Helen marks it approved in `art/production.csv`. Then the file at the manifest path (`public/art/<id>.webp`) is used.
- Search: glyph, accent-insensitive PT/EN guide ("shiue" finds 雪), PT/EN gloss, radical ID (R061).
- Review report page (`/review`).

## Completed (phase 2)

- **Dictionary** (`/dictionary`): characters, words and expressions, topic filter, the same search (glyph, accent-insensitive PT/EN guide, PT/EN gloss). Filters live in the URL, so language changes keep them.
- **Hanzi lab** (`/hanzi`): the 350 lessons in course order, and separately the glyphs that only occur inside words and phrases (with occurrence counts, opening occurrence pages). No prerequisites.
- **Radical catalogue** (`/radicals`, `/radical/R001`…): all 214 Kangxi keys grouped by stroke count, reference glyph and forms as supplied, course characters indexed under each key, and the key's shapes as visible components (`graph.components`). Character cards link their index radical here, still shown apart from visible parts. Radical readings carry the note that they are index references, not everyday speech.
- **Pronunciation** (`/pronunciation`): opens with 妈 麻 马 骂 吗, then tones.json sections in file order (orientation, the five tones with their drawn contours, pairs, connected speech, practice, tricky sounds), the calibration phrase, and the 325 syllable groups (respelling + examples, syllable keys never shown). No microphone, no scoring. Words named in the lesson text link to their cards when the whole Chinese run is an entry.
- **Writing** (`/writing`, paused since phase 4, code kept): optional, ungraded, transient tracing for 一 二 三 十 人 口 木 中. Stroke order from Make Me a Hanzi (via `hanzi-writer-data`, Arphic Public License; licence served at `/licenses/ARPHICPL.txt` and credited on every writing screen). Only the 8 glyphs are copied into the build. Steps from writing.json; hide/show model; clear; nothing saved.

## Completed (phase 3)

- **Itinerary** (`/journey`): schematic map with numbered markers along the route (approximate coordinates in `src/content/geo.ts`; no borders or base map), next to the ordered timeline, which is also the accessible list. Stops can be reordered with up/down buttons; the order is saved locally and can be reset. No dates or bookings anywhere. Approved city art appears as thumbnails.
- **City pages** follow the reader's order for previous/next and carry a passport box. A city is stamped only when the reader presses "Carimbar passaporte" (and can remove it). Visiting never stamps automatically and never counts as mastery.
- **Passport** (`/passport`): the 11 stamps set in type from `journey.json` (real glyphs, no drawn seals), filled or outlined.
- **Discovery tile** on Home rotates daily across culture topics, graph routes and scenes, with an "Outra descoberta" button. The continue tile stays.
- **Culture** (`/culture`): topics opened one at a time in file order (replaced in phase 4 by the open index).
- Progress (order, stamps, culture count, discovery offset) lives in a versioned local store (`src/state/progress.ts`, key `meihua.progress`, v1) that validates what it reads. Since 2026-12-24 it also lives in IndexedDB, with backup and restore.

## Completed (phase 4, from `meihua-complemento-fase4.zip`)

- **Navigation**: five macros from `navigation.json` (Início, Dicionário, Música, Minha jornada, Cultura). Children appear as local tabs (links with `aria-current`) only inside the active macro; `navigation.match` decides the active macro for deep links (`/e/…`, `/g/…`, `/radical/…` → Dicionário; `/travel/…`, `/passport` → Minha jornada; `/routes` → Música; `/search` → none). "Modo viagem" is a top-bar shortcut, not a sixth item. On phones under 600 px the language selector moves into the menu so search and the shortcut keep their room. `/review` stays reachable but is out of the menu; the learner-review tab (`/dictionary/review`, phase 6) is hidden by its flag.
- **Writing paused** (`flags.writingEnabled=false`): no menu item, no button on character cards; `/writing` redirects to `/hanzi` and `/writing/:glyph` to `/g/:glyph`, keeping the query (return tokens survive). The code stays for later.
- **City pages**: the complement's intro, "História e lugares" highlights (title, body, what to observe, entry chips that return to the city, documentary image credits with licence and source-page links, no image files bundled, sources as links), "Palavras para reconhecer", "Use durante a visita" (scenes, opened with the city as context) and culture topics. Passport box uses the complement's wording: "Carimbar visita", "Visita registrada", "Desfazer carimbo", with the description "Seu registro de passagem, não de domínio do idioma." Same `meihua.progress` v1 store, stamps by W####, explicit click only.
- **Passport**: description, count of stamps that match the itinerary, and "Próxima parada" in the reader's own order.
- **Travel mode** (`/travel`): the 15 scenes as tasks with their intro, a filter, and an optional city selector that puts that city's scenes first without hiding the others. Scene pages: intro, "Reconheça os sinais" (recognise text + anchors), practical note, then the phrase groups (175 distinct phrases): bold Chinese with tone drawings and guide, translation, a "Mostrar ao atendente" button per row (full-screen card, Escape closes). "Selecione apenas o que se aplica" sits above the groups. Related scenes link on. Without art the list still works.
- **Dialogues** (4): closed by default; opening one is the deliberate act. Each turn shows its role ("O que você pode dizer" / "O que você pode ouvir"). Staff answers (E0225–E0232, `neverAutoShow`) appear only there, never in search, lists or cards, and no dialogue turn has a show button. A note says platforms, times and durations are examples. `isAutoHidden` was not changed globally.
- **Culture**: open, filterable index of the 12 topics (`/culture`); topic pages keep the kit's original introduction and list the complement's articles (`/culture/:key`); article pages (`/culture/:key/:article`) show body, what to observe, words, cities, image credits, sources and, for the Lantern Festival, the 2027 calendar note (20 Feb 2027, Qinhuai programme to be checked separately). A new `culture:` return token brings word cards back to the article.
- **Audio**: clips are chosen by (ref, voice), so a staff line can use Yunxi while the traveller uses Xiaoxiao. A clip is offered only when (1) it is approved in `audio/approved.csv` (app root; columns `file,approved,notes`, file = the 16-hex MP3 name), (2) the MP3 exists in `public/audio/`, and (3) the server answers it as `audio/mpeg` (so the SPA fallback page never counts as audio). One clip plays at a time, with loading and error states. Today every job is `planned`, so no control appears. Only approved jobs ship in `public/content/audio.json`; the plan size is in `version.json`.
- **Song with your own media**: on the song page, "Ouvir com seu próprio arquivo" opens a local audio file (object URL, nothing uploaded or stored) and an LRC file parsed in the browser (port of `kit/tools/sync.py`). Offset in ms, current line follows the latest start ≤ time − offset, "Tocar desta linha" seeks, "Marcar início da linha" marks lines by hand with "Desfazer", and "Exportar LRC" saves locally. No timing is invented and the lyrics are not distributed.
- **Song with Helen's recording (bundled locally)**: Helen supplied the 2026 remaster MP3 of 一剪梅 (費玉清) with a word-by-word LRC, a word-by-word SRT and a line SRT. They live in `public/media/song/` (`song.mp3`, `words.lrc` exactly as supplied, `kit.lrc`, `manifest.json`). The Música page finds them, plays the song and follows it word by word: the current line large with the current word marked, the section (Estrofe / Refrão / Instrumental), and the full timed lyric list (tap a line to jump). The kit's two lines (雪花飘飘, 北风萧萧) light up with their guide and translation as they are sung, including the second chorus, and "Tocar desta linha" jumps to them. Without the folder the page falls back to "Ouvir com seu próprio arquivo".
  - Timing source: the word-by-word LRC (the line SRT starts up to 1 s early; the word SRT matches the LRC). Every word ends where the next begins. A line's last word lasts at most the song's average word length (801 ms), because the timing tool folded instrumental stretches into line endings (間 ran 15 s into the instrumental). This is Helen's rule.
  - `kit.lrc` is made by `scripts/align_lyrics.py`: it matches the file's lines to the kit's lines after a traditional→simplified conversion used only for matching (OpenCC), keeps the kit's own text, and writes sections from Helen's lyric sheet: verse 0:26.93, chorus 1:21.80, instrumental 2:07.24, chorus 2:36.45, end 3:21.90. Matched: 雪花飘飘 at 1:21.80 and 2:36.45, 北风萧萧 at 1:25.28 and 2:40.06. The other 18 rows are not in the kit.
  - **Use**: this is a commercial recording. Helen does not intend to commercialise the app; if she publishes it, it is for her own personal use. At her request the MP3 is part of the app's files (committed with them, not git-ignored) and `npm run build` copies it into `dist/`. Rights would be needed before any public release.
- **Song page, listening only (Helen, 2026-12-20 evening)**: with the recording present, the Música page shows only the title and artist, the player, the current section, the large sung line and the full timed list. The kit's lyric cards, word chips, themes and notes appear only when there is no recording (nothing was removed from the rest of the app). A return token `?line=N` now lands on the timed row that sings that kit line.
- **Pinyin on the song page (Helen's explicit exception to the kit rule "no pinyin in the UI", for this page only)**: pinyin with tone marks sits under each character as `<ruby>`/`<rt>`, small, light and mineral grey; the active character's reading takes a faint wine tint. It follows the same clock as the hanzi (no second timer). No tone numbers anywhere. Everywhere else the app still shows only the Brazilian guide, and the build's no-pinyin guard still covers `public/content`. Jost and the CJK webfont misplace the macron on ā/ē, so tone-marked text uses the system sans.
- **Multilingual layer** (`public/media/song/mapping.json`, Helen's file, unchanged): verse (`verseId`), sung occurrence (`occurrenceId`), token (`tokenId`), time and translations are separate. Occurrences attach to the timed rows by order and normalised text; token times come from the app's own character timestamps (first character's start, last character's end). The JSON's own timestamps are not used (they differ by up to 150 ms; listed in the report). Selectors: Pinyin / Fonética personalizada (token by token, exactly as supplied), and English / Português (rascunho) / Русский (rascunho) / Sem tradução. The full line translation sits under the line; the per-token glosses are listed as chips and never searched for inside the poetic line. Two separate states: the token the clock is on and the token the reader picks. Picking a word or a gloss opens a card (pinyin, custom phonetics, EN/PT/RU glosses, the kit dictionary entry when one exists for 47 of 54 tokens, its audio when approved) and never moves the music; "Ir para este trecho" jumps on request. Other clips no longer pause the song.
- **Review utility**: `npm run song:check` validates the mapping (20/20 occurrences matched, 146 characters covered, no overlaps or gaps, syllable counts, custom phonetics per token = line, glosses), checks that token times stay inside their rows and in order, compares the file's pinyin with readings built from the kit's approved data, and writes `reports/song-review.json`. Corrections are made in `mapping.json` (versioned by its `schemaVersion`) and checked again. No menu entry.
- **Performance**: Journey, Travel, Culture, Radicals, Pronunciation, Writing and Review load on demand. Initial JS 424 kB (132 kB gzip), the same as the phase-3 baseline (421 kB / 129 kB) despite the new features. Public content JSON is 544 kB in total (audio plan no longer shipped).

## Art

| Uploaded file | Manifest entry | Why |
| --- | --- | --- |
| Palácio de Inverno em Tinta Chinesa.png | `city-01` 北京 (16:9) | Prompt: Forbidden City roof and a distant winter wall |
| Vila Aquática Chinesa à Luz de Lanternas.png | `city-02` 南京 (16:9) | Prompt: lantern reflections along the Qinhuai River |
| Pintura Sumiê de Flores e Chá.png | `scene-tea` (4:3) | Prompt: tea leaves, white tea, oolong tea |
| Natureza-morta chinesa com arroz e ameixeiras.png | `scene-food` (4:3) | Prompt: menu, cooked rice, chopsticks (the notebook reads as the menu) |
| Montanhas de Zhangjiajie em Névoa sumiê.png | `city-03` 张家界 (16:9) | Prompt: mist and sandstone pillars |
| Cascata e Aldeia nas Montanhas Nebulosas.png | `city-04` 芙蓉镇 (16:9) | Prompt: waterfall below timber houses |
| Vila Fluvial Chinesa em Tinta Sumiê.png | `city-05` 凤凰 (16:9) | Prompt: stilt houses and a river bridge |
| Paisagem de Guilin em Tinta Chinesa.png | `city-06` 桂林 (16:9) | Prompt: karst hills on the Li River (covered boat, not the city-07 bamboo raft) |
| Hotel em Tinta Chinesa.png | `scene-hotel` (4:3) | Prompt: reception, window, lift |
| Paisagem chinesa com jangada e lanterna vermelha.png | `city-07` 阳朔 (16:9) | Prompt: Yulong River bamboo raft |
| Paisagem de Guangzhou em tinta chinesa.png | `city-08` 广州 (16:9) | Prompt: Canton Tower above the Pearl River |
| Onsen em Paisagem de Tinta Chinesa.png | `city-09` 从化 (16:9) | Prompt: steaming open-air hot spring (16:9, so not scene-spa) |
| Paisagem de Shenzhen em Sumiê com Robô.png | `city-10` 深圳 (16:9) | Prompt: modern towers, small service robot |
| Paisagem de Xangai em Tinta e Névoa.png | `city-11` 上海 (16:9) | Prompt: Oriental Pearl Tower across the Huangpu |

- Converted to WebP (quality 84, original size) at the manifest paths in `public/art/`.
- While `npm run dev` is running, editing `art/approved.csv` or adding a file to `public/art/` re-runs the content sync and reloads the page (Vite plugin in `vite.config.ts`).
- Approvals are recorded in `art/approved.csv` (app root), not in `kit/art/production.csv`, because the kit is checksum-locked. The sync script merges both. Add a row with `yes` to approve more images.
- City pages with approved art put the title over the pale left third, as the prompt intends. On phones the title moves below the image. Scenes show the image without HTML labels for now (label coordinates are not defined yet).

## Test results (2026-12-20, container, headless Chrome)

| Command | Result |
| --- | --- |
| `python kit/tools/validate.py` | OK: structure, navigation, cue parser, audio job coverage, checksums |
| `python extension/tools/validate_extension.py --base .` | OK: 1609 entries, 11 cities, 15 scenes, 25 articles, 24 highlights, 175 scene phrases, 4 dialogues, 33 sources, 18 media references, 1617 audio jobs |
| `npm run lint` / `npm run typecheck` | clean |
| `npm test` (Vitest) | 43 / 43 passed (incl. word-timing tail cap and the song-layer review). New: extension merge and every cross-reference, staff answers hidden and never cards, no pinyin/internal/sandhi in any public file, five macros and active-macro matching, hidden learner review, writing flag, audio by (ref, voice) and approved-only, SPA fallback rejected as audio, synthetic LRC fixture (parse, overlap and bad-seconds errors, offset, export), culture return token, open culture filter, explicit stamp and undo, writing redirect |
| `npm run build` | passed; initial JS 424 kB (132 kB gzip) + route chunks of 1–10 kB; CSS 357 kB (mostly font-face ranges) |
| `npm run e2e` at 390 and 1440 px | 248 / 248 passed (with the bundled song: word line, pinyin ruby position and size, no tone numbers, token from the clock, EN line, custom phonetics, RU draft tag, hide translations, pick word and gloss, music not moved, go to passage, second chorus as its own occurrence, instrumental, return token, listening-only page). Everything from phase 3 plus: five macros, active macro and tab, travel shortcut, travel index (15 tasks, city filter orders without hiding, search), scene groups, no audio controls while unapproved, dialogue closed until opened, staff line inside it with role label and no buttons, show card focus and Escape, city highlights with source links and credits (no image binaries), highlight word → back to city, city → scene keeps city context, culture index (12, filter), 2027 article note, writing redirects, no writing button, stamp/undo labels, local song media with a synthetic WAV + LRC (lines timed, seek highlights line 2); axe, overflow and pinyin checks on every new screen |

Screenshots were reviewed at both widths. Not yet tested on real mobile hardware, and offline/PWA is not claimed.

## Acceptance status

| Criterion | Status |
| --- | --- |
| Distinguish 入口 from 出口 in context | Done (cards, tone pair note, scenes) |
| Change language without losing the selected item | Done |
| Play a validated audio sample | Done: 1,605 approved clips play, online and offline |
| Find a hotel-window request offline | Done: tested with the server switched off, after a reload (Chrome; real iPhone still to be tried) |
| Return to the city | Done (city return token) |
| No generated characters burned into art | Done (no art generated; seal uses real glyph in type) |

## Remaining dependencies

- **Audio**: 268 clips on review hold and 1 proposed. The decisions go in `audio/tts-decisions.csv`; the list is in `reports/wave-5/02-media/audio-pending.csv`.
- **Art**: 18 of the 36 planned images are approved. Mark the others in `art/approved.csv`.
- **Documentary images**: all 18 are in the app, with author and licence. 6 sights and 9 articles have no photograph yet.
- **A real iPhone**: follow `docs/MOBILE_QA.md` before the trip.

## Editorial questions for Helen

1. **App-shell strings** not covered by `ui.json` (skip link, "Voltar à música", "Radical de índice", "Partes visíveis", placeholders, etc.) were written for the app in `src/i18n/appStrings.ts`, in all three languages. Please review, especially the zh-CN. Should they move into a versioned `ui.json` patch?
2. **LXGW WenKai Medium**: the npm webfont package only ships Light / Regular / Bold. Regular is used now. Supply a licensed Medium file, or keep Regular?
3. **Approval marker** in `production.csv`: the app treats `yes`, `sim`, `true`, `x`, `1` or `approved` as approved. Which value will you use?
4. **City badge**: only the 11 itinerary stops get "Cidade". Topic `location` also contains languages, countries and directions (中文, 巴西, 北方), so it is not used for the badge. 东京, 香港, 澳门 currently have no badge. OK?
5. **Connected 3 + 3 view**: shown only for two-syllable words, under a "Tons" disclosure, lexical first. Confirm this matches your reading of D1/D2.
6. Six expressions with 哪儿 have fewer respelling words than syllables because of the `fusion` merge (E0048, E0054, E0056, E0058, E0074, E0093). Displayed as supplied; no action unless you want per-syllable alignment later.
7. The review report page uses English column headings (internal tool). Fine?
8. **Art style**: the two city images use red walls and lanterns, while the city prompts ask for monochrome ink wash with selective detail. They are approved as you asked. Should future cities follow the same colour level?
9. **city-02**: the water town reads as Nanjing's Qinhuai River. Now that 凤凰 (city-05) has its own stilt-house image, the two are distinct.
10. **Syllable examples** in syllables.json include 18 radical keys (e.g. R035, R203). They show and link to the radical page. Since the guide says rare radicals should not be read alone as everyday speech, keep them or show only lesson examples?
12. **Map coordinates** are approximate city centres I added (not kit data). OK to keep, or do you prefer a different map treatment (e.g. an approved illustrated map later)?
13. **Personal examples** (name, birthday) stay hidden. Replacing them with the learner's own details would need new Chinese text, which I must not generate. How should this work: a fixed set of variants you supply, or keep them out?
11. **Stroke data**: Make Me a Hanzi is widely used but not an official standard. Please confirm the order for the 8 glyphs (especially 中 and 口) before calling it vetted.

### Phase-4 conflicts and questions (from the complement)

14. **Editorial draft**: the complement's new Chinese, respellings, neutral tones and cultural text were authored outside this app and are marked `editorial-draft`. They are shown verbatim. They need a human Mandarin review before any wider release, especially the guide, neutral tones and sandhi. I did not "correct" anything.
15. **Culture progression**: phase 3 opened topics one at a time; the complement's UX asks for an open, searchable index. The open index now replaces the progressive reveal (the old `cultureShown` counter is kept in storage but unused). OK?
16. **Search and staff answers**: the contract says E0225–E0232 never appear in search. They are now excluded from search entirely. The allergy example (E0150) keeps the earlier rule (exact match only). Confirm.
17. **`sandhiHints`** (33 candidate pairs) and `internal.pinyin` are stripped from public files. Nothing in the UI used them. If a later phase needs sandhi pairs, they should come as display-ready data without pinyin.
18. **Audio approval**: the UX says audio only "se aprovado". I added `audio/approved.csv` (outside the locked kit, like art). Is a per-file list the approval flow you want, or would you rather approve by voice/batch?
19. **Song playback flag** is the string "only-after-licensed-or-local-media-and-cues". I read it as: local media + cues allowed, no bundled recording. The local player is behind a closed disclosure on the song page.
20. **Phase-4 app-shell strings** (≈30, e.g. "Filtrar temas e artigos", "Diálogo de exemplo", "Ajuste de tempo (ms)", "Ouvir com seu próprio arquivo") are in `src/i18n/appStrings.ts` with zh-CN. Please review, or supply them in a future `ui-extension`.
21. **Mobile top bar**: under 600 px the language selector moved into the menu to make room for "Modo viagem". Alternative: a sticky bottom travel button. Preference?
22. **Dialogue speakers**: Yunxi (male) voices staff; the traveller uses Xiaoxiao. The UX asks to compare Xiaoxiao vs Xiaoyi first; changing the traveller voice means regenerating job IDs (new hash), not renaming files.

### Song questions (2026-12-20)

23. **翦 vs 剪**: your lyric sheet and the timing files have 一翦寒梅 (翦). The kit's title entry W0105 is 一剪梅 (剪). The kit has no 一翦寒梅 line, so nothing was changed. Should the title stay 剪 while the lyric keeps 翦?
24. **Full lyrics**: the 20 timed rows show as you supplied them (traditional characters, no guide or translation), inside the song player only. Guide and translation exist only for the kit's 2 lines (the kit marks the lyrics as not public). For full treatment of the other lines, supply simplified text, guides and translations in a content update; I can't write them.
25. **Line split**: the kit splits 雪花飘飘 / 北风萧萧 into two lines; your file has them as one row. They are aligned by word timing.

### Song layer questions (2026-12-20)

26. **PT and RU translations and glosses** in the mapping file are marked in its own notes as newly authored, not approved. They are shown with a "rascunho" tag. English is the reference layer. Approve or replace them?
27. **Pinyin differences** between your file and the kit's approved data (the file's pinyin is shown): 總有 zǒng (kit marks 3+3 sandhi: zóng), 你我 nǐ (kit: ní), 冷冷 lěng (kit: léng), 時候 hou neutral (kit: hòu), 一翦 yì (kit has no reading for 翦, so 一 stays yī there). 像, 就 and 翦 have no reading in the kit at all. Which convention for sung pinyin: lexical tones, or the kit's connected-speech tones?
28. **Sections**: the file says verse_1 / verse_2 / chorus_1 / chorus_reprise; the player uses Estrofe / Refrão / Instrumental from your lyric sheet. Keep it simple, or show verse 1/2 and reprise?

- **Azure AI Speech (20/12, done for eligible items)**: Helen approved ("tudo", max quality). 1,605 MP3s generated with zh-CN-XiaoxiaoNeural (staff lines Yunxi), 48 kHz 192 kbps mono, in `public/audio/zh-CN/<category>/` (77 MB, versionable; `.env.local` ignored). 0 failures, `validate` 0 problems, ~8,300 billable chars sent (≈ US$0.13 at the reference price). 269 held items not generated. `sync-content.mjs` ships every manifest clip (`src/data/audio-manifest.json`, no pinyin) unless `audio/approved.csv` says `no` for it. Play buttons: entry pages (all characters/words/expressions), city pages, tone set, travel rows and dialogues; shared speed selector 0.75× / 0.9× / 1× (pitch kept, remembered in `meihua.audioSpeed`). vite dev sync now ignores `public/audio/zh-CN` and is debounced. Tests: lint, typecheck, 43/43 unit, build OK; e2e not rerun. Nothing committed.

## Next phases

Phases 4.5 to 6.1 were done on 2026-12-24 (last section). What is left is in `docs/KNOWN_LIMITATIONS.md`.

## Arte: ameixeira, pardal e Xiaomei (2026-12-21)
- Aprovadas em art/approved.csv: music (ameixeira na neve, topo da página Música), hero (galho com pardal, capa do Início), bird (pardal, no cartão Descoberta do Início), xiaomei (guia, no topo do Modo viagem). 18/36 imagens.
- bird e xiaomei convertidas para 800x800 WebP com transparência; music e hero mantêm 1913x822.
- Observações: o hero traz um pardal colorido além do pedido monocromático; Xiaomei encosta no topo e na base (pedido era 10% de margem).
- Testes: tsc, eslint, vitest 43/43, build, e2e 248/248.

## Meihua-UX (2026-12-21)

Aplicado no app atual, sem recriar nada. A demonstração HTML do kit não foi copiada (nem player, dados ou CSS global).

**1 · Entrada e música**
- `/` redireciona (replace) para `/dictionary`, preservando query e hash. O logo leva ao Dicionário. Rotas desconhecidas mostram "Item não encontrado" com link ao Dicionário. A página Início, o item e a vitrine Hoje saíram. `src/routes/Home.tsx` ficou sem uso; pode ser apagado.
- O Dicionário abre em Palavras e expressões: busca e atalhos para Laboratório de caracteres (汉字), Radicais e Pronúncia na primeira dobra. A lista de caracteres não aparece mais aqui (só via `?kind=character`). A aba vira "Caracteres" até 760 px.
- Em /song, sem o cabeçalho ilustrado, a chamada, o título grande e o "Ouvir a música". Ficaram um h1 só para leitor de tela e a linha faixa · intérprete junto ao player. Player, LRC, timestamps, solo, idiomas, mapeamento, ret/line: sem mudança.
- Consequência: as artes `hero` e `bird` (só usadas no Início) e `music` (topo da Música) não aparecem mais no app. Seguem aprovadas em art/approved.csv.

**2 · Navegação**
- `src/meihuaUX/` recebeu Context.tsx, context.css, media.json e relations.json do kit, além de covers.json e gloss.json (vindos de docs/). Única mudança no Context.tsx: o Glossary ganhou a prop `initialOpen`, usada para reabrir o termo na volta.
- O Rail substitui a navegação lateral antiga, na ordem Dicionário, Música, Minha jornada, Cultura, com `active` vindo da macro (inclui /e, /g, /hanzi, /radical, /travel). No desktop: grid `auto minmax(0,1fr)` e expansão salva em `meihua.rail`. Até 760 px: barra inferior com 4 destinos, que some enquanto se digita. Abaixo de 600 px, idioma e ajuda de leitura ficam num botão de preferências no topo.

**3 · Cultura**
- Os 12 cards usam TopicCover em grade 3/2/1. A capa é a foto ou obra do artigo quando já existe localmente; senão, a arte da jornada (docs/covers.json). História imperial abre direto em Duas capitais, uma direção.
- `Visual` aparece logo após o título do artigo, em cada ponto turístico com mídia e no glossário quando a foto ainda não está visível. Com dois registros, vira galeria. Se a foto falha, entra a arte local, rotulada "Ilustração Meihua", sem crédito ao fotógrafo. Os créditos documentais continuam abaixo.
- `scripts/culture-credits.mjs` (roda no `npm run content`) gera `public/culture/credits.json` a partir de src/meihuaUX/media.json.
- `tools/images.py --fetch` falhou nos 18 IDs: o proxy deste ambiente e o da VM do seu PC bloqueiam upload.wikimedia.org e collectionapi.metmuseum.org (relatório em meihua-image-report.json). Imagens locais por origem: Commons 0/11, Met 0/7. Pendentes: photo-beijing, photo-nanjing, photo-zhang, photo-feng, photo-guilin, photo-yulong, photo-canton, photo-shenzhen, photo-pearl, photo-furong, photo-conghua, met-plum-moon, met-plum-winter, met-landscape, met-oracle, met-robe, met-phoenix, met-guqin.

**4 · Glossário**
- `src/meihuaUX/integration.tsx` traz o `ContextGlossary` (adaptador do Glossary), usado no artigo e no tema de Cultura, nos pontos turísticos e nas palavras da cidade da Jornada, e em Conexões ("Palavras dos percursos"). Ele junta entryIds e cityIds sem repetir e esconde E0012, E0197 e E0150.
- O painel mostra: Reading com o guia do dicionário, MP3 local, explicação de docs/gloss.json, contexto pelas relações (describedBy = ponto turístico; mentionedIn = "Aparece neste trecho", só a observação), imagem, caracteres, sinais e frase.
- Só "Abrir ficha completa" leva a /e/:id?ret=…. Na volta, o termo reabre na mesma altura da tela, com o foco no botão. A Viagem segue com os cartões e o modo atendente de antes.

**Testes (2026-12-21)**
- tsc OK · eslint OK · vitest 44/44 · build OK · kit validate OK · Playwright 404/404 (390 e 1366 px, mais 360, 375, 390, 768, 1024, 1366 e 1366 px a 200%).
- Ajustes de teste: o check "nenhum botão de Mostrar no diálogo" agora ignora os botões de áudio e velocidade que o pipeline de áudio colocou nos diálogos; o teste da vitrine Descoberta saiu junto com a página Início.

**Pendências editoriais**
- 29. Textos novos de interface no appStrings: Neste contexto, Ponto turístico, Aparece neste trecho/artigo, Parada da jornada, Sinais, Frase, Palavras dos percursos (PT/EN/ZH). Precisam da sua revisão.
- 30. 故 não está entre os 350 caracteres de lição, então aparece sem leitura própria no painel de 故宫; 宫 mostra "gong".

## Onda offline e aprendizagem (2026-12-24)

Fases 4.5, 5, 5.1, 6 e 6.1. Os detalhes estão em `docs/`; aqui fica o resumo.

- **Carregamento**: um arquivo por domínio, pedido quando a tela precisa. Uma falha em Cultura não impede o Dicionário. Fontes chinesas em subconjuntos do acervo.
- **Imagens documentais**: 18 de 18 no app (11 do Wikimedia Commons, 7 do Met), cada licença confirmada na fonte.
- **Áudio**: 1.605 arquivos decodificados um a um, todos válidos. Nenhum foi gerado, movido ou trocado.
- **Offline**: PWA instalável, oito pacotes para baixar, pausar, conferir e remover.
- **Progresso**: IndexedDB, com migração do que já existia e cópia de segurança em arquivo.
- **Viagem**: favoritos, Meu bolso de viagem, "Estou em…" e cartão em tela cheia com anterior e próximo.
- **Conexões**: grafo calculado sobre os dados existentes, com origem e regra em cada relação.
- **Praticar**: dentro do Dicionário, dez tipos de exercício e revisão em 1, 3, 7, 14, 30 e 60 dias.
- **Editorial**: importador com simulação e modelos para artigos longos. Nenhum artigo novo foi escrito.
- **Música**: tela, tempos e camadas iguais. O pinyin continua só nela. Publicações saem sem a gravação; cada pessoa escolhe a sua no aparelho.
- **Testes**: 985 de 985 no navegador, 220 de 220 unitários; tipos, estilo, kit, extensão e mídia sem erro.
- **Ainda não testado**: iPhone real, Safari, GitHub Actions e Vercel.

**Atualização visual mobile (2026-12-24)**
- Até 760 px, as cenas usam `src/scenes` (SceneHero, SignStrip, PhraseDeck, PocketShortcut, IconButton) e `src/styles/scene.css`. A partir de 768 px nada mudou.
- A arte `scene-airport` está aprovada; a flor continua à espera.
- Testes: 1217 de 1217 no navegador, 228 de 228 unitários. Detalhes em `reports/wave-5/10-mobile-ui/RESULTADOS.md`.

**Refinamento mobile e consulta lexical (2026-12-24)**
- Tocar em uma palavra abre som e tradução no próprio lugar (`InlineLexeme`). As páginas completas abrem só de propósito.
- Dicionário com uma busca só, na barra de cima. `/search` leva a ele.
- Testes: 1442 de 1442 no navegador, 241 de 241 unitários. Detalhes em `reports/wave-5/11-refinamento-mobile/RELATORIO.md`.

**Rodada 6, viagem (2026-12-24)**
- 24 situações com 80 palavras e 96 frases novas: acervo de 1.785 verbetes. Ficam em `editorial/packs` e `editorial/complements`.
- Cenas com filtro por sinal e treino "O que posso ouvir?". Caracteres e radicais respondem em uma faixa abaixo da linha.
- Áudio novo: ver o kit 6.1, abaixo. Os 1.605 antigos não mudaram.
- Testes: 1504 de 1504 no navegador, 260 de 260 unitários. Detalhes em `reports/viagem-6/RELATORIO.md`.

**Kit 6.1 (2026-12-24)**
- Os 47 sinais das cenas seguem `sinais.json`. Fechar o sinal traz de volta a frase anterior. Vale também na tela larga.
- "O que posso ouvir?" toca a resposta no primeiro toque; "Revelar resposta" mostra escrita, leitura e tradução.
- A busca do Modo viagem alcança palavras, falas, respostas e leituras.
- Áudio editorial: planejado em `editorial/complements/*/audio-plan.json`, na pasta `viagem-seis`. Voz aprovada por Helen em 2026-12-24, pelas seis amostras. 176 planejados, 176 gerados e oferecidos.
- Detalhes em `reports/viagem-6.1/RELATORIO.md`.

**Jornada v4 (2026-12-27, sem commit)**
- 61 lugares em onze cidades, com moods, fichas, mapas por nome, calendário, hospedagens, ponto de retorno e "Preparar para a China". Guia em `docs/JOURNEY.md`.
- Banco local versão 2, com três tabelas novas. Backup geral sem nada da viagem; cópia privada à parte.
- `VITE_JOURNEY_GUIDE=off` volta às páginas anteriores.
- `scripts/sync-content.mjs` grava só o que mudou e não apaga mais a pasta: no Windows isso fazia o servidor do preview gastar processador sem parar.
- Testes e medições em `reports/jornada-v4/RELATORIO.md`. Falta: iPhone real.
- Fotos no pórtico: 49 dos 61 lugares com foto própria, 9 com foto da região só na ficha aberta, 3 com o ícone. 51 fotos novas do Wikimedia Commons, todas locais e nos pacotes offline ("Tudo disponível" foi de 78,3 para 94,7 MB). Relatório por lugar em `reports/fotos-portico/RELATORIO.md`. 330 testes unitários e 1.774 verificações de navegador.

**Pendências editoriais novas**
- 31. 606 textos novos da interface e 72 textos do guia da jornada esperam tradução aprovada: `reports/editorial/linguistic-backlog.csv`.
- 32. 255 relações prováveis entre caracteres esperam decisão; nenhuma aparece no app.

## Meihua v5 (2026-12-27, branch `feature/meihua-v5`, pull request opened 2026-12-28)

Done: new gate and lighter veil, icons, brush-marked titles; one-touch bookmarks, saved filter, drawn and dated stamps; Portuguese, English and Russian across the interface, guide, lexicon and culture; five landscapes, a free photograph for Impression Liu Sanjie, a photo viewer with zoom; 46 new recordings of place names and a playing indicator.

Waiting on Helen: nine place names to hear (`reports/v5/audio/ouvir-9-nomes.html`), Chinese wording still shown in English, free photographs for W0011-poi-06 and W0011-poi-07, test on a real iPhone. Report: `reports/v5/RELATORIO.md`. Checkpoints: `reports/v5/00-checkpoint/`.

## Primeira visita com a Xiaomei (2026-12-28, na `main` pelo pull request 4, publicada)

Um passeio de quatro passos para quem abre o app pela primeira vez, nos quatro idiomas, com a arte e os textos entregues por Helen. Quem já usa o app não é interrompido e encontra o passeio em Preferências. Como funciona e o que ele nunca muda: `docs/TOUR.md`.

- O teste da Jornada que falhou no GitHub (v4 e v5) media a página antes de ela parar em computadores lentos. A correção é só do teste.
- O app não abria com o armazenamento do navegador bloqueado (`src/audio/speed.ts`). Corrigido.
- Falta: iPhone real, e a revisão dos rótulos acessíveis em chinês e em russo.

## Fichário v6 (2026-12-28, ramo `feature/meihua-v7`, sobre a `main` com a v5 e o tour)

O Dicionário vira um fichário com abas por tema, seis frases abrem em blocos, e a mesma linguagem compacta passa pelas cidades, pelos lugares e pelas demais telas. 42 verbetes novos: acervo de 1.827. Como funciona: `docs/CARDS.md`. Relatório: `reports/fichas/RELATORIO.md`.

- As oito respostas de atendente (E0225 a E0232) tinham gravação só na voz Yunxi e diziam "Áudio ainda não disponível". Agora tocam, sem virar fala de quem viaja.
- Falta: Helen ouvir as 42 gravações novas (`reports/fichas/audio/ouvir-42-audios.html`) antes de instalar. Até lá os 42 verbetes mostram o alto-falante riscado.
- Falta: decidir a transliteração. O pacote escreve algumas sílabas de um jeito diferente do resto do app. A lista está no relatório.
- Falta: iPhone real e VoiceOver.

## Meihua v7 (2026-12-28, no mesmo ramo, sobre o Fichário v6)

A identidade visual das três pranchas entregues por Helen: 24 ícones próprios, os carimbos ilustrados das onze cidades com o especial 梅花, a cidade e a atração redesenhadas e as palavras de cada um dos 61 lugares, com volta à mesma ficha. Como funciona: `docs/IDENTITY.md`. Relatório: `reports/v7/RELATORIO.md`.

- O que não mudou: áudios, fonética, tour, favoritos, datas, ordem das cidades e o formato da cópia de segurança. O carimbo especial é calculado na hora e não é guardado.
- O pacote de cada cidade ganhou o som das palavras dos lugares dela (de 0,1 a 0,9 MB). Quem já tinha a cidade baixada vê "Atualização disponível" e baixa só o que falta.
- Falta: nove nomes de lugares ainda sem gravação aprovada. Depois da escuta, `node tools/media/voice_waves.mjs` desenha o som deles.
- Falta: iPhone real e VoiceOver.

## Meihua v8, o Atlas (2026-12-28, ramo `feature/meihua-v8`, sobre a `main` com a v6 e a v7)

23 fotografias novas nos pórticos, com a foto anterior guardada em “Outra referência visual”, e 23 leituras em Cultura: quatro poemas verso a verso, doze cozinhas e sete passagens da história. Como funciona: `docs/CULTURE.md` e `docs/JOURNEY.md`. Relatório: `reports/v8/RELATORIO.md`.

- Os pacotes das cidades com foto nova cresceram. Quem já tinha a cidade baixada continua com a foto anterior sem internet, até tocar em atualizar.
- O que não mudou: áudios, léxico, fonética, `guide.json`, favoritos, carimbos e dados do aparelho.
- Falta: fotos livres e exatas para W0011-poi-06 e W0011-poi-07. W0005-poi-02, W0011-poi-04 e W0003-poi-14 continuam com imagem de contexto e o aviso.
- Falta: iPhone real e VoiceOver.

## Meihua 8.1, o álbum ilustrado (2026-12-28, ramo `feature/meihua-v8.1`, sobre a v8)

25 desenhos nas leituras de Cultura e um álbum novo, **Símbolos**, no alto do índice: nove símbolos, do fio vermelho ao pinheiro de Confúcio, cada um com a sua fonte e uma pergunta para quem lê hoje. Como funciona: `docs/CULTURE.md`. Relatório: `reports/v81/RELATORIO.md`.

- Os desenhos vêm com o app e aparecem sem internet: o app guardado passa de 4,3 para 5,3 MB. Os pacotes das cidades não mudaram.
- O pinyin, que só aparecia na música, acompanha também o nome dos nove símbolos e o de Yuè Lǎo. A fonética dos verbetes é a de sempre.
- O que não mudou: os 23 textos da v8, as fotografias da Jornada, áudios, léxico, fonética e dados do aparelho.
- Falta: iPhone real e VoiceOver.
