# Progress

- [x] Phase 1: Verify and make it runnable offline (`--mock`, `check:svg`, render test, preview check)
- [x] Phase 2: Fix correctness (`pet-state.json` write order, commit search API accuracy, honest streak labels)
- [x] Phase 3: Workflow hardening (`.github/workflows/dragon.yml` concurrency, conditional commit, keep-alive, token/timezone)
- [x] Phase 4: Visual quality (preview inspection, fix visual issues, light/dark `<img>` verification)
- [x] Phase 5: Real interactivity (issue templates, README links, `.github/workflows/interact.yml`, sanitization & rate limits, final README sync)

## Smooth Dragon Vector Redesign (`smooth-dragon`)
- [x] Step 1: Build furious smooth-vector head & eyes (`previews/head-test.svg`), then adult body & wings
- [x] Step 2: Scale dragon across all 5 growth stages (egg, hatchling, young, adult, elder) with horns, glow, and scars
- [x] Step 3: Redraw all accessories and companions in smooth vector style
- [x] Step 4: Update `svg-check` (200 KB limit) and tests, run `npm test` and `npm run preview`, generate `previews/index.html`

## Artwork Dragon Redesign (`artwork-dragon`)
- [x] Step 1: `scripts/prepare-art.js` + WebP assets (`assets/dragon/*.webp`), 600px volcanic dragon panel + stats sidebar, `VYRAK` ("The Crimson Sovereign") default name, 5-stage SVG + PNG renders inspected
- [x] Step 2: Small fixes (single title, transparent corners, consistent fixture, font stack), calibrated `assets/dragon/stages.json` via `previews/calibration.png`, CSS breathing, eye glow, 8 ambient embers, snout smoke, and `prefers-reduced-motion`
- [x] Step 3A: Per-stage scale & mouth calibration in `assets/dragon/stages.json`, calm moods (`happy`, `sleepy`, `peckish`, `asleep`, `sulking`) via overlays/filters, single status word sync, 25-card `stage × calm mood` render tests & preview grid, PNG inspection, and README sync
- [x] Bug fix: Confirmed shared `renderDragon` per-stage scale (`egg` 214px / 35.7%, `hatchling` 231px / 38.5%, `young` 292px / 48.7%, `adult` 392px / 65.3%, `elder` 365px / 60.8%) and fixed singular `1 COMMIT TO ...` grammar
- [x] Eyelid & asleep fix: Sampled per-stage `lidColor`/`lidShade` in `scripts/prepare-art.js`, added gradient eyelids with lash line & highlight, hid eye glow when closed, softened `asleep` filter to `brightness(0.75) saturate(0.65)`, and verified all 12 head crops at 4× zoom (`previews/eyelids-4x.png`)
- [x] Calibration fix: Updated `snout` (nostril) and `mouth` (front mouth line) fractions in `assets/dragon/stages.json` for `hatchling`, `young`, `adult`, and `elder`, verified at 4× zoom (`previews/calibration-4x.png`)
- [x] Removed drawn eyelid overlays, added optional `<stage>-closed.png` → `<stage>-closed.webp` support in `prepare:art` & `stages.js`, updated `peckish` (`translate(0 3)` + dimmed eye glow), and re-calibrated `adult` (`0.879, 0.233`) & `elder` (`0.860, 0.272`) eye centers at 4× zoom
- [x] Step 3B: Fire moods (`onFire`, `hyper`, `hungry`) + egg glow/cracks pulse, separated outer `translate` from CSS-animated inner `<g>`, 40-combo `stage × mood` render tests, 8-mood `previews/index.html` grid, and PNG + mid-frame inspection
- [x] Replaced vector flames with optional painted fire-scene art (`assets/dragon/fire/<stage>-fire.png` → `<stage>-fire.webp` < 150 KB in `prepare:art`, `fireFloorShade` + `fireEdgeGlow` + `fire-scene-scale` in `stages.js`/`card.js`), missing-file fallback (`brightness(1.1)`, `eye-glow-fast`, embers), flame-free `hyper` warm glow, updated tests (17/17), `README.md`, and `CREDITS.md`
- [x] Hungry mood fix: Added calibrated `belly` anchors in `assets/dragon/stages.json`, concentric expanding `belly-ring` circles + wavy tremble lines + tilted `*grumble*` pill, `dragon-rumble` shake on dragon group only, slower/dimmer `eye-glow-hungry`, egg crack-only hungry state, and 3-frame + 4× belly PNG verification
- [x] Hungry-mood adjustments: Centered `adult`/`young`/`elder` belly anchors on pale chest scales (`calibration-belly-4x.png`), replaced outline rings with radial `bellyRumbleGlow` pulse, nudged `*grumble*` pill clear of neck scales, and verified `adult` + `hatchling` forced frames & 4× belly crops
- [x] Step 4: Smooth vector hunger bar (8px rounded track, inner shadow, level-based gradient fill, 4s CSS shimmer sweep, smooth vector drumstick icon, `HUNGER` / `<pct>% FED` labels), updated render tests, and 4× inspection at 0/25/73/100%
- [x] Security & interaction pass: Audited `.github/workflows/*.yml` (set `dragon.yml` `cancel-in-progress: false` to match `interact.yml`, confirmed `env:` isolation & least-privilege permissions), added `--mock-issue` to `src/interact.js` (`previews/mock/`), added hostile-input & XML-escaping tests in `test/interact.test.js`, and documented Feed/Pet/Name & camo cache delay in `README.md`
- [x] Interaction follow-ups: Verified non-owner rejection produces polite reply and zero state/SVG changes (`--mock-issue`), added `processIssueBatch` in `src/interact.js` + `--batch`/`--finalize` in `.github/workflows/interact.yml` to handle all open dragon-prefixed or `dragon`-labeled issues per run, and tested with two simulated issues
- [x] README restructure: Moved developer docs to `docs/PROJECT.md`, turned `README.md` into a short `@ChopraArhaan` profile page with `VYRAK` embed & Feed/Pet/Name links, and removed redundant `README.snippet.md`
- [x] Shipped to `ChopraArhaan/ChopraArhaan`: Merged `artwork-dragon` into `main` (PR #2), verified `dragon.yml` & `interact.yml` on `main`, updated `README.md` & `docs/PROJECT.md` links to `ChopraArhaan/ChopraArhaan`, pushed `main` to `ChopraArhaan/ChopraArhaan`, set `PET_TIMEZONE=Asia/Kolkata` & `write` workflow permissions, and confirmed `dragon.yml` run `49814814260` and live profile README at `https://github.com/ChopraArhaan`
