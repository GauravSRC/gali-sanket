# GaliSanket · गली संकेत

[Open the live inspection desk](https://gali-sanket.vercel.app/demo) · [Two-slide summary](submission/Summary.pdf) · [Pitch](submission/Pitch.pdf) · [Abstract](submission/Abstract.pdf) · [Handoff](docs/MANUAL_STEPS.md)

One crew has a limited shift. Which reported problems and uninspected streets should it visit next, and what should it record? GaliSanket prices field work and directed travel together. Unknown condition remains explicit. This is an independent Hack Uttar Pradesh 2026 prototype from team outlier, Gaurav Singh, IIT (BHU), Varanasi.

![Illustrative shift planner](submission/screenshots/02-desk.png)

## Try it in three minutes

1. Compare Complaint first with GaliSanket at 60 minutes. Check the lost visits, depot return and reserve cost. Open Edit plan to require stops or reorder them.
2. Start the Station Road inspection. After the first online load, take the browser offline. Select a finding, record scope and confirm privacy. Save and open the review. Reload offline.
3. Reconnect. In this illustrative local demo the conflict button is a rehearsal. Keep the latest revision, enter a decision reason and request action. Check coverage and the audit history. A local save has no cloud receipt.

All demo zones and reports are illustrative. Use synthetic photos only. The optional authenticated workspace still uses schematic routing. Human acceptance does not certify safety. There is no automatic complaint or dispatch.

## Reproduce

Use Node 22.x (22.14.0 tested) and npm at the repository root. No environment values are needed for the public path.

```sh
npm ci
npx playwright install chromium webkit
npm run doctor
npm run dev
```

For the production PWA use `npm run build` followed by `npm start`. Run `npm run verify` for lint, strict typing, unit and PostgreSQL checks, build and browser journeys. `npm run experiment` regenerates the registry and compressed run logs. `npm run handoff` prints the actual revision. See [manual steps](docs/MANUAL_STEPS.md) for Kaggle, private services, video capture, static and hosted release commands.

## What the measurements say

In [8,100 simulated shifts](apps/web/public/results.json), the default 20% policy averaged 1.80 findings per shift and 47.3% recent coverage, compared with 2.07 and 44.9% for complaint-first. Nearest had higher coverage. Giving up immediate yield is a policy choice. No local time savings, fairness or field accuracy follow. [Protocol](experiments/protocol.md) · [Methods](docs/PLANNER_METHOD.md) · [Limitations](docs/KNOWN_LIMITATIONS.md)

## Implementation

The React PWA uses the same TypeScript planner in a browser worker and in Node. IndexedDB stores edits. Supabase Auth, private media and server-confirmed receipts are optional. Gemini has a deterministic fallback. A browser worker validates and runs the four-label SSDLite package. [Architecture](docs/ARCHITECTURE.md) · [Verification](docs/VERIFICATION.md) · [Model](docs/MODEL_CARD.md) · [Data](docs/DATA_CARD.md) · [Privacy](docs/PRIVACY.md) · [Originality](docs/ORIGINALITY.md) · [Third-party notices](docs/THIRD_PARTY_NOTICES.md)

The local MP4 is generated under `submission/GaliSanket.mp4` and excluded from Git. Captions, PDFs, editable sources and the release receipt are in [submission](submission/). The deployment uses Vercel CLI. Git pushes do not redeploy it automatically.

## Detector status

<!-- model-status -->
Full training is pending. Browser and CPU checks used development weights.
<!-- /model-status -->
