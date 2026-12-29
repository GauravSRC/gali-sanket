# Verification and evidence

## Trained browser release

<!-- model-status -->
**India holdout · 677 images · AP50 15.25% · mAP@50:95 5.33%. D10 AP50 0.00%.**

The grouped RDD2022 test contains 631 groups. At the class cutoffs, 113 of 368 negative images triggered a false alarm. A human must check every suggestion.

Training source `9fdd8264eb70f908b5abc0618124d6712469953a` · best validation epoch 10 of 14 completed. Browser parity matched 300/300 native boxes. This checks implementation consistency only.

WASM · 1 thread · startup 399.9 ms · first inference 94.3 ms · 5 warm inferences, median 76.0 ms and p95 80.2 ms. Desktop Chromium canary only.

ZIP `e8981921be74b3f15adb6b3b5d14b63fd536f90559e6fd612b6b04d6910263d4`

ONNX `83135229fd7bde76a3105b799f3a374311d4d22ff0715cc96255dc927422ac5f`
<!-- /model-status -->

The [receipt](../data/manifests/runtime-validation.json) records the digest, browser, provider, timings and maximum absolute errors. The [registry](../data/manifests/model-result.json) preserves the Kaggle history, per-class metrics and calibration. The application source is the parent revision used to render the release. The packaging commit contains the verified ZIP and generated files. These are separate from the immutable training revision.

## Reproduce locally

- Node 22.x. Run `npm ci`, `npx playwright install chromium webkit`, `npm run verify`, `npm audit` and `npm audit --omit=dev`. Verification runs ESLint, TypeScript, Vitest, Vite and Playwright. The app shell precaches its fonts, schematic, planner and simulation registry. WASM and model bytes load on demand.
- Desktop Chromium and 390×844 WebKit exercise a real offline save and reload, simulated conflict, manual review, keyboard controls, reduced motion, Hindi, budget and route edits, optional EXIF-oriented synthetic images, blocked storage and a missing channel. Trained tests use the checked-in ZIP or `GALI_TEST_BUNDLE` before first release. They check damage rejection, reload and channel changes, metrics, a separate synthetic illustration, overlay pixels, empty results, cancellation and errors. Mocked transport tests disable service workers to control HTTP responses. The offline journey runs with a real service worker.
- Python 3.12 CPU. Install [local dependencies](../ml/local-lock.txt), then run `python -m pytest -q ml` and `python ml/run.py --mode smoke --out .cache/smoke`. Tests cover notebook JSON and cell compilation, XML handling, duplicate groups, empty-image gradients, greedy matching and tied cutoffs. The four-cell smoke run used the corrected notebook and a disposable output directory. The supplied Kaggle notebook records the original GPU training. No GPU rerun of the revised trainer is claimed.
- [8,100 simulation rows](../experiments/runs.jsonl.gz) and [aggregate estimates](../apps/web/public/results.json) are synthetic. [Language fixtures](../experiments/intake.json) cover 80 correlated test templates with shared vocabulary. The earlier run returned 240/240 expected slots. This does not measure dialect or Gemini accuracy.
- PostgreSQL tests use PGlite with simulated Supabase Auth and Storage catalogs. The migration runs twice and checks role isolation, receipt reuse, invalid revisions, media, model publication, channel read access and quotas. Gemini requests use mocks. Hosted Auth, RLS, Storage, live provider calls and physical phones need independent testing.
- [Submission hashes](../submission/release-manifest.json) cover the rendered decks, abstract, captioned video, subtitles and screenshots. Run `npm run release:check` to rehash them. Use `python ml/check_bundle.py PATH_TO_ZIP` to check the graph, generated anchors, raw parity and native postprocessing independently. Rendering checks clipping and missing fonts and images. Check the site, deep links and active ZIP after each separate deployment. See [manual steps](MANUAL_STEPS.md).
