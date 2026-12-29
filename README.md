# GaliSanket · गली संकेत

**Which streets should one inspection crew visit before its shift ends?** GaliSanket weighs reported damage against places with little recent evidence, including the time to travel, inspect and return.

[Try the live desk](https://gali-sanket.vercel.app/demo) · [Explore the evidence](https://gali-sanket.vercel.app/evidence) · [Pitch PDF](submission/Pitch.pdf) · [Submission kit](submission/)

![Inspection desk with a 60-minute route across six illustrative zones](submission/screenshots/02-desk.png)

## Try one shift

1. Open the desk online. Change the budget from 60 to 80 minutes and back. Switch between **Complaint first** and **GaliSanket** to see which stops change.
2. Open **Edit plan**. Mark required visits, adjust the exploration share and move stops. The planner checks the directed route again before approval.
3. Start an inspection. Once the app has loaded, go offline, record a scoped observation, save it and reload the record. Use synthetic examples only.
4. Reconnect and review the history. A reviewer records a reason for follow-up. An inadequate view leaves the condition unknown.
5. On **Evidence**, choose **Load & verify metrics**. On **New report**, attach a redacted synthetic image to try the optional local detector. No sign-in or API key is needed.

The public demo uses 24 illustrative checkpoints, synthetic incidents and local browser storage. No road authority receives reports. A conflict simulation lets one person rehearse review without claiming a cloud receipt.

## The allocation decision

Busy streets can generate many reports of the same issue. A quiet street may have no recent inspection. GaliSanket keeps known concerns and observation gaps in separate queues. A supervisor can see how much time a coverage check consumes and which reported visit it displaces.

The planner first schedules mandatory stops. By default it targets 20% of remaining minutes for seeded gap visits. Whole visits can overshoot that target. Remaining tasks compete on declared value per additional minute, including directed travel and service. Reversal and manual edits are recosted. Only a completed, scoped observation updates coverage. See the [algorithm and assumptions](docs/PLANNER_METHOD.md).

### Equal-budget simulation

| Policy | Recent coverage | Findings per shift |
|---|---:|---:|
| Complaint first | 44.9% | 2.07 |
| GaliSanket, 20% reserve | 47.3% | 1.80 |
| Nearest | 49.2% | 1.77 |
| No coverage | 42.9% | 2.17 |

The default gained **2.4 percentage points of recent coverage** against complaint first while finding **0.28 fewer targets per shift** on unrounded means. Nearest covered more checkpoints. The best choice depends on the crew's objective.

These are synthetic results across nine scenarios, three shift budgets and 30 paired seeds. Recent coverage counts checkpoints with a scoped observation less than 30 days old, including prior observations, out of 24. Seven policies and three reserve variants produced [8,100 run records](experiments/runs.jsonl.gz). Detector results did not drive the simulations. [Protocol](docs/EVALUATION_PROTOCOL.md) · [All estimates and intervals](apps/web/public/results.json)

## Experimental visual suggestions

<!-- model-status -->
**India holdout · 677 images · AP50 15.25% · mAP@50:95 5.33%. D10 AP50 0.00%.**

The grouped RDD2022 test contains 631 groups. At the class cutoffs, 113 of 368 negative images triggered a false alarm. A human must check every suggestion.

Training source `9fdd8264eb70f908b5abc0618124d6712469953a` · best validation epoch 10 of 14 completed. Browser parity matched 300/300 native boxes. This checks implementation consistency only.

[Watch the silent captioned walkthrough](submission/GaliSanket.mp4) · [Browser evidence](https://gali-sanket.vercel.app/evidence)
<!-- /model-status -->

SSDLite suggests longitudinal cracks (D00), transverse cracks (D10), alligator cracking (D20) and potholes (D40). D10 had only three positive calibration images and eight test instances. Its available evaluation showed no useful detection. Fine cracks and potholes can be missed. Raw box scores are ranking signals. An empty result cannot establish road safety. No town-level field performance or engineering certification is claimed.

[Model card](docs/MODEL_CARD.md) · [Data card](docs/DATA_CARD.md) · [Evaluation registry](data/manifests/model-result.json) · [Browser receipt](data/manifests/runtime-validation.json) · [Limitations](docs/KNOWN_LIMITATIONS.md)

## How it works

```mermaid
flowchart LR
  A[Reports and observation gaps] --> B[TypeScript planner worker]
  B --> C[Supervisor route review]
  C --> D[Offline field checklist]
  D --> E[(IndexedDB)]
  E --> F[Human review]
  F --> A
  G[Verified ONNX bundle] --> H[Local WASM worker]
  H -. suggestions .-> D
  E -. optional sync .-> I[Supabase workspace]
```

React, TypeScript and Vite power the installable app. SVG renders a bundled street graph. Dexie stores scoped events, drafts and edited evidence. English, Hindi and Hinglish intake produces editable drafts. [Architecture](docs/ARCHITECTURE.md) · [Design background](docs/ORIGINALITY.md)

## Run and verify

Use Node 22.x, npm and the repository root.

```sh
npm ci
npx playwright install chromium webkit
npm run dev
```

For a production-style offline rehearsal run `npm run build` followed by `npm start`. Run `npm run verify` for lint, typing, unit tests, local SQL policy tests, production build and browser journeys. `npm run experiment` rewrites the simulation registry with a new timestamp and source revision. [Verification details](docs/VERIFICATION.md)

**Training and release.** The [Kaggle notebook](notebooks/GaliSanket_Kaggle.ipynb) supports CPU smoke checks and GPU training with Python 3.10–3.13 wheels. Training uses only the labeled RDD2022 India training partition. The public model is packaged independently from private checkpoints and example photos. See [reproduction and release steps](docs/MANUAL_STEPS.md) for the pinned SHA, dependencies and reviewed ZIP workflow. Training is unnecessary to use the demo.

**Optional services.** For a private test workspace, apply the [Supabase migration](supabase/migrations/202612290001_setup.sql) and set the public project URL and publishable key using [.env.example](.env.example). Gemini requires explicit consent, server configuration, authentication and quota admission. Live integrations need separate testing. Never put a service-role key or Gemini credential into a browser variable. [Privacy](docs/PRIVACY.md) · [Deployment](docs/DEPLOYMENT.md)

## Submission and attribution

[Summary](submission/Summary.pdf) · [Technical abstract](submission/Abstract.pdf) · [Walkthrough captions](submission/demo.srt) · [Release manifest](submission/release-manifest.json)

Hack Uttar Pradesh 2026 · Spatial Web & Smart Civic Infrastructure · **outlier** · Gaurav Singh, IIT (BHU), Varanasi. Independent prototype. A consenting facilities pilot would measure missed concerns, actual travel and reviewer workload.

Original code is distributed under the [scoped MIT license](LICENSE). Third-party packages, fonts, pretrained weights, trained model artifacts and datasets have separate terms. Credit to Arya et al. for [RDD2022](https://doi.org/10.6084/m9.figshare.21431547.v1) and to the PyTorch, TorchVision and ONNX Runtime projects. [Notices](docs/THIRD_PARTY_NOTICES.md)
