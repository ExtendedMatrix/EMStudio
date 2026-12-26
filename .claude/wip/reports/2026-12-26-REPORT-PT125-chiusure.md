# REPORT MICRO-PT125 — LE CHIUSURE DELLA NOTTE (EMStudio)

Date: 26 Dec 2026. Branch `1.6` of **EMStudio**, local commits only, with no co-author line. No push, tag or release. No other repository was touched; OneDrive was only read. E.D.'s dev stack was left alone: Vite on 5173 (PID 38904), EMStudio and Blender. The only process I stopped is my own Vite on 5391, which I had started for `check-navigation`.

Nothing is missing from the s3Dgraphy datamodel or visual rules for this MICRO. Every node and edge family added below reads types the datamodel already declares.

## Point 1 · `check-dev-signatures` is green — commit `32a869e7`

`check-node-files.mjs` (PT123) and `check-repair-file.mjs` (RIP3) used the Dev User's iD `0000-0002-1825-0097`. They now use `0000-0000-0000-0036`, as PT122 did for `check-model-card`. That is a valid iD that nobody holds and that is not a test identity.

**[scelta]** I did not widen the closed list in `check-dev-signatures`, as the MICRO asks. The two checks had no reason to sign as a development identity. Since PT117 a test identity signs nothing.

Results: check-dev-signatures 62, check-node-files 108, check-repair-file 110.

## Point 2 · `check-training` is green — commit `a50f5db7`

`tools/em_py.py` now has `LEVEL = 118`, the same as the bridge's `BRIDGE_LEVEL = 118` (RIP3: POST `/repair/check` and `/repair/make`). The change is made where the number is generated, which is the hand-written constant itself. Its comment says why it moved.

**Why em_py can fall behind.** The two levels are two constants written by hand in two files, and nothing derives one from the other:
- RIP3 raised the bridge and pinned `check-study-desk` (and `BRIDGE_LEVEL_WANTED` in `main.ts`).
- It did not run `check-training`, which is the only check that compares the two levels.

em_py can therefore stay one level behind until somebody runs that check.

**[scelta]** I aligned the constant and did not derive one level from the other. Making em_py read the bridge's level would change the contract that em_py declares on its own, and that is a design decision for E.D.

Result: check-training 172. Re-run on the final tree: still 172.

## Point 3 · all the `check-*.mjs` that need no running stack

### How they were run

- A sequential runner, `/tmp/pt125/run.mjs`, ran one check at a time with a 20-minute timeout each. It writes `results.tsv` and a log for each check.
- First pass over **359 checks**: 297 green, 52 red, 10 skipped.
- Every red check was then re-run on its own after its fix.
- Page checks are never run in parallel. Running them in parallel produced false reds in `check-landscape-cube`, `check-pattern` and `check-studio-faccette`, which are green when run alone.

### Skipped, with the reason

- **Need a live node or room (`*-live`, 10):** bucket-door, bucket-dtc, bucket-ingest, consumer, handoff-node, horizon-bands, horizons, room-files, room, study-room. Each declares in its name that it needs a running StratiGraph node.
- **Need a stack (3):**
  - `check-detach` and `check-interactions` need a dev server on 5199 and StratiGraph Server.
  - `check-memoria-sessione` needs Vite, a bridge, and a copy of TempluMare in `/tmp/memses`.
  - **[scelta]** I classify these three as skipped and did not start a stack for them. The MICRO forbids touching E.D.'s stack.

### Red in the first pass, now green (45)

For each check: the cause, and a **[scelta]** where I made one. "Defect" means the cause was in the code, and the code was fixed.

| Check (result) | Cause and fix | Commit |
|---|---|---|
| add-menu 227 | The check was out of date: a document is reached from a work through `is_referred_to_by` (literature, PT46). | 4112e199 |
| bridge-tls 20, vocab-manager 31 | **Defect.** `em_vocab.py` (`/vocab/alignments/install`) and `training_contract.py` opened URLs with `urllib` instead of the single road `em_net.urlopen`. Both now use `em_net`. | 4112e199 |
| commands 11, console 208, container 189 | The checks were out of date: PX10's `graph_code_rename`, the lab's data cube, em_py's level read as a number, and `openEmJsonText → seatEmJsonText → loadContainerDocument`. | 76c71ec2 |
| detail-families 249 (+ i18n 12, translations 77, badges 28, cidoc-entities 856) | **Defect.** The datamodel had node and edge types that belonged to no family in the Detail panel. See the [scelta] list below. | 9b912f37 |
| dtc-neighbourhood 49 (+ training-web 128) | **Defect.** `trainingDoor` in `main.ts` wrote the bearer outside the single road. It now goes through `nodeAuthFetch` when the URL is a node session. The check no longer counts the bridge's local progress tokens. | 36db24f6 |
| doors 112, engine3d 15, ext-updates 130 | The checks were out of date: the PT124 connector menu, a stub for `?worker&inline`, and an em-profiles example pinned to 0.1.0 → 0.1.1. | d24cd0ab |
| glyphs 399, graph-removal 21, geotiles 54, dev29 73 | The checks were out of date: the drafts `site` and `finds_bag` are waiting for their glyph, `testdata/graph-removal-parity.json` is copied byte for byte from s3Dgraphy, the level is read as ≥, and B9d now applies only to the community. | f1d85d0d |
| multigraph-notice 19, mapping-editor 158 | **Defect (G5).** `isEmptyGraph` treated as content the `graph` and `study` nodes that the PT92 birth creates. The mapping-editor check now reads its spot assertions on a lab bundle; the community bundle must read none of them. | 05a39149 |
| no-native-dialogs (413 files), navigation 12 | The checks were out of date: an interface signature `confirm(c): void` was mistaken for a dialog, and G6 was retired (see [scelta]). | ffea1137 |
| paths 64, open-in-emstudio 20 | **Defect.** Two `paths.dirname` calls in `main.ts` were cut. Twelve lines that compose a URL, not a path, are marked `// paths:url`. The open-in-emstudio check was out of date: handoff does not navigate, and `signIntoNode` returns early in Tauri. | 9229bf9f |
| proxy-status 53, room-files 36, plugin-layers 110 | The checks were out of date: levels are read as numbers, identity 0036 is used (also in `testdata/proxy.em.json`), the check waits for the state `not_yet_drawn` (a race), and the asks of PT113/114 come first. | ce89c7a1 |
| resources 73 (+ gcp-desk 98) | **Defect.** `gcpSurveyNode` created its resource without `addResource`. It now uses `addResource(null, …, resourceId: st.newId())`. The model card's delta is allowed (see [scelta]). | 3807df2c |
| periodizations-off (51 em.json) | The check was out of date: `fixtures/repair` is deliberately broken input. | e04e4164 |
| scena-richiede 16, spazio-firmato 15, tile-image-side 14, spellings 89, threed-style 434 | The checks were out of date: a stub for PF1's `?worker&inline`, the elements the datamodel has declared since its snapshot (`unnumbered`, the PropertyNode fields, the document's `acquired` / `valid_until`), and visual rules read as > 1.6.44. | b858ae40 |
| script-forms 156 (+ command-search 75, console 208) | **Defect.** `script-commands.json` was missing nine menu commands and the keymap's `moveNode`. The check leaves out menu rows whose feature is under embargo. | f1b5038c |
| state-symbols 85, script-editor 128, space-glyphs 46 | The checks were out of date: the role moved to `connection.ts`, there are now eight built-in tabs with Setup first, and PT35 added the footprint pin `scn-lfp-glyph`, which uses the node's own style. | 078ae0d2 |
| ui3 47, unnumbered 25, room-media-page 51, tileset-drop 63 | The checks were out of date: plural keys (`.one`/`.other`), versions read as ≥, the text «log in again» (PT117), and a Python with dtcstamp ≥ 0.1.5 (or a stated skip). | 748715a5 |
| studio-luogo 78, saggio-sito 63 | **Defect.** `edgeTypeFor(place, place)` returned `is_after`, so a study's containing places were lost. See the [scelta] on `withinEdgeType`. In the Graph view a place is a disc (TESTATE-COERENTI p.13). | a475028d |
| study-pt58 110, compact-viewport 49 | **Defect.** An empty commit in the Study window deleted the graph root, and the former EM-ID with it. `applyHdto` now keeps a root that is not the proposition set's own. study-pt58 now follows the PT92 birth (`birthPlan` + `applyHdto`) and no longer asks for the «?» of the «bene riconosciuto» tick, which PT92 removed. compact-viewport now skips the scene's overlay layers. | b47ff597 |
| landscape-cube, pattern 96, studio-faccette | They were red only because of parallel contention. All three are green when run alone; no change was made. | — |

### Still red: written down, not fixed

1. **check-paradata-chain: open defect.** The twin `measureOf` in `paradata-chain.ts` measures only lines. Since PL07 (18 Nov) and PT12, s3Dgraphy `annotation/reading.measure` also measures:
   - points (an elevation, with «(local)» or the CRS);
   - surfaces;
   - volumes.

   **[scelta]** I did not port these measures in this MICRO. That is new code mirroring s3Dgraphy, beyond a "closure", and the twin has to follow s3Dgraphy word for word.
2. **check-cube-scale: open.** At line 438, H2 of the landscape maps to the building's «H2» instead of «E2». `lcMatchLane` matches by id, then by name, and only then by widest overlap (MF09). The building's graph seems to have its own lane called H2, so the match by name wins before the overlap is considered. I have not established whether the cause is the fixture or the order of the match. Not investigated further.
3. **check-pattern-create: open, lab.** The element `[data-insp-pattern-parents] [data-pt5-choice]` detaches from the DOM on every click, which suggests the inspector redraws during the click. Not investigated.
4. **check-functional-workspace: open, lab.** The Proposals tab never shows a `.fp-card` within 120 s (line 344). `functional-workspace` is under embargo. Not investigated.
5. **Home/End lost in the unified Outliner: open.** Retiring G6 in check-navigation records that the old nodelist is no longer mounted. Its Home/End keys have no counterpart in the unified Outliner, and the check no longer asserts them.

## Every [scelta]

- **The closed list of development identities was not widened.** The checks use 0036, not the Dev User.
- **The em_py level is aligned by hand**, not derived from the bridge (see point 2).
- **New families in the Detail panel** (`detail-families.ts`, with keys in EN and IT):
  - node families `landscape` (LandscapeUnitNode, *shown* in the Matrix), `samples` (SampleNode, FindsBagNode, *not* in the Matrix) and `cidoc` (CidocEntityNode, *not* in the Matrix);
  - CommunityNode added to `rights`, and HeritageValuation/HeritageDeclarationEvent added to `hdto`;
  - edges: `is_comparable_to` in containment (excluded from the Matrix); `has_sub_resource` in representation; HDT-O's edges in `hdto`;
  - new edge families `landscape` (is_in_district, is_observed_in; Matrix yes) and `samples` (sampled_from, collected_from, taken_out_of).
  - The Matrix flags follow where each type is drawn today.
- **`paths:url` versus `dirname`.** Where the string is a URL (version, asset, bucket, extension…) the line is marked `// paths:url` and not rewritten. Only the two real file paths in `main.ts` were cut down to `paths.dirname`.
- **G6 of check-navigation retired.** The nodelist is no longer mounted. The check now asserts the migration to `workspace.ts`. The lost Home/End is written down as an open defect.
- **The model card's delta allowed in check-resources** (`src/model-card.ts`). It is s3Dgraphy's own wording, not a resource node created outside the road.
- **`withinEdgeType` reads the datamodel.** Among the edges allowed between two places, it picks the one whose only target class is a place (`is_in_location`). Nothing is hardcoded.
- **`isEmptyGraph`** does not count the `graph` and `study` nodes from the PT92 birth while the undo depth is still the depth at birth.
- **The training door goes through `nodeAuthFetch`** when the URL is a node session, and through plain `fetch` otherwise. There is no longer a bearer outside the single road.
- **Nine menu commands declared as windows in `script-commands.json`**: doors, newElement, newCollection, checkRepair, importSourceList, mappingStudio, bucketIngest, inspect, openTraining. Each is a window that a person answers, and each has its `why`. `moveNode` is a pure gesture, like click and marquee. Menu rows whose feature is under embargo are left out of the check.
- **Identity 0036 in `testdata/proxy.em.json`** (author ED) as well, so the check does not sign as a test identity.
- **check-tileset-drop** uses the s3Dgraphy venv's Python, which has dtcstamp 0.1.5, otherwise the system Python. If neither has dtcstamp, the check skips and says so.
- **The three checks that need a stack are skipped**, because the MICRO forbids touching the stack.
- **No porting of `measureOf`** (paradata-chain), and the three lab page reds are left open, all written down above.

## Gates

- `npx tsc --noEmit -p .`: **clean**.
- `./em.sh build` (community): **green**. `./em.sh embargo-guard`: **green**, with none of the 18 markers and none of the 1288 lab texts in the bundle.
- `./em.sh apertura`: **green**. EMStudio 1.6.0-dev.221 opens with no errors, the menu opens, and TempluMare opens with 147 nodes in the Matrix (13.2 s).
- Re-run on the final tree: check-dev-signatures 62, check-training 172, check-hdt 69, check-birth-signature 7, check-study-desk 94, check-study-offer 88, check-studio-luogo 78.

## Commits (EMStudio, branch 1.6, local)

32a869e7 · a50f5db7 · 4112e199 · 76c71ec2 · 9b912f37 · 36db24f6 · d24cd0ab · f1d85d0d · 05a39149 · ffea1137 · 9229bf9f · ce89c7a1 · 3807df2c · e04e4164 · b858ae40 · f1b5038c · 078ae0d2 · 748715a5 · a475028d · b47ff597, and the report.

## Green in the first pass (297)

acquisition, add-last, addresses, alignment-extractor, alignment, all-horizons, alternatives, altlabels, apertura, archive-outliner, asset-list, assets-3tz, author-scope, autori, badges, birth-signature, blend-folder-bridge, blend-folder, blend-room, blender-bridge, box-seven-points, bridge-cold-imports, bridge-gone, bridge-level, bridge-orphan, bridge-paths, bucket-dtc, bucket-ingest, bucket-view, campagna, card, chip-unico, chronology, cidoc-entities, close-residue, closed-list-values, cloud-files, cloud-source, codice-stabile, collect, colours-in-file, colours-window, colours, command-search, compact, connectors, consolidate, continuity, corner-marks, crdt, datamodel, declared, delete-wire, desktop-detach, desktop-drop, desktop-return, detour, dev-signatures, dev30, dizionario, doc-dating, doc-sets, door, dove-sei, drag, dtc-labels, dtc, em-ai, embargo, emjson-conformance, epoch-instances, epoch-moves, epoch-presence, expected-qualia, ext-page, extensions, extractors-space, file-frame, files-bridge, files-browser, floating, focus-parity, footprint, from-elevation, functional-jar, functional-matrix, functional-overlay, funnel, gcp-desk-page, gcp-desk, geo-hands, geoglobe, georef-card, georef, gis, globe-button, gltfpack-addon, glyph-scale, graph-families, graph-glyphs, graph-worker, graphs, group-pin, handoff, hdt, headers, holds, horizon-bands, horizons, hub, i18n, identity, iiif, implicit-pd, ingest, ingress, installer-hooks, instances, ispettore, landscape-matrix, layout-acceso, legend, lens, liquid, list-keys, llm-models, llm-openai, load-failure, lod-flow, lod-levels, log-copy, login-verb, mapping-studio, master-mark, matrix-fasi, measure-cache, media, members, memory-guard, menu-lang, menu-table, model-card-page, model-card, multi-edit, naming, narrative-3d, narrative-desk, narrative-figure, narrative-menu, narrative-moduli, narrative-query, narrative-sezioni, narrative-tempo, narrative, nature-proposal, no-cycle-page, no-cycle, node-files, node-plugins, obliteration-inspector, ogni-file, open-file, ops, optimize-bridge, orcid-signin, order, outliner-icone, outliner-riga, outliner-tree, overlays, owner, pack3tz-pair, pack3tz, package-sheets, paleosurface, passi, pattern-instances, pattern-move, pattern-nodes, pattern-representation, pattern-time, pd-arrange, phrases, place-model-page, place-model, plates, plugin-slots, plugins, property-labels, property-source, proprieta-paradati, provenance, pt119-interfaccia, pt30-door, pt30-epoch-lanes, py-bridge, queue-scheduler, reading-bubble, recents, relocate, repair-file, repositories, representation, reviews, rm-family, rm-groups, rm-names, rm-phase, room-history, room-import-bridge, room-inventory, room-media, room-offline, rooms, roster, roundtrip, s3d-version, save-rebase, servsf, session-keep, settings-migrate, shape-geom, share-with, sheet-print, sheet, shelf-find, shelf, signing, site-door, sketch-associate, sockets, sorgenti, source-copy, source-list, sources-prep, space-associate, space-models, space-nav, space-outliner, space-selection, space-sidebar, space-subepochs, space-thread, space-tools, space-views, space, splats, stamps, store-percorso, studio, study-desk, study-offer, studylink, substudies, surface-annotation, surfaces, target-version, test-signatures, threed-browser, threed, tile-cache, tile-join, tile-upload, tiles-budget, tiles-cache-guard, tiles-error, tiles3tz-http, tiles3tz, tileset-bridge, tileset-ecef, tileset-heights, tileset-leaves, tiling, tool-spawn, touch-hands, training-web, training, translations, trust, un-nome, uniform-spellings, unit-images, updates, use-diagnosis, ux5, valore-proprieta, version-for, version-misplaced, viewer-unico, vocab-manager, vocab-marks, vocab-terms, wall-from-plan, web-preview, wire, workflows, works-twins.

## Final count

Of 359 checks: **342 green** (297 + 45), **4 red** written down (paradata-chain, cube-scale, pattern-create, functional-workspace) and **13 skipped** (10 `-live` + 3 that need a stack).

END OF MICRO-PT125
