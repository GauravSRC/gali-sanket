# Account and release handoff

Use PowerShell at the repository root. Steps 1 and 2 are already done for the public demo. The trained public release requires neither another Kaggle run nor a private account. Steps 3–7 describe optional setup or reproduction. No secrets are required for the local demo or public-data training. Keep credentials in the relevant provider’s dashboard. Never paste credentials into Git, notebook outputs, screenshots or command history.

## 1. Confirm the public revision

- Account owner check. Open https://github.com/GauravSRC/gali-sanket in a signed-out tab. The default branch is main. This build pushed normal commits. Run `git remote get-url origin`, `git status --short --branch` and `npm run handoff`. Expect the public origin and a full 40-character SHA. The handoff file is ignored.
- If the remote lags, authenticate with `gh auth login` in your own browser, then run `git push origin main`. If visibility changed, review GitHub → Settings → General → Danger Zone before making any change. Kaggle needs read access to the chosen commit. No rewriting or force pushing. Use `npm run budget` before additional commits. The absolute history cap is 29.

## 2. Verify the deployment

- Open https://gali-sanket.vercel.app/demo and refresh https://gali-sanket.vercel.app/review/4b14f6da-c56d-4cf1-8de3-000000000203 in a private browser. Expect Inspection desk and the illustrative repair claim. The CLI project is **gali-sanket** in **gauravsrcs-projects**, Hobby, Node 22.x, preset Other, root `.`, install `npm ci`, build `npm run build`, output `dist`. No env values are required.
- Vercel reported the GitHub integration was absent. CLI deployments work. To enable automatic deploys yourself, use Vercel Project Settings → Git → Connect Git Repository, authorize only this repository through the GitHub app, and choose main. If you prefer CLI, use the following commands. Authenticate with `npx vercel login` only if prompted. Check scope before confirming.

```powershell
npx vercel link --yes --project gali-sanket --scope gauravsrcs-projects
npx vercel deploy --prod --yes --scope gauravsrcs-projects
```

A successful production alias should open without Vercel login. If a refresh fails check vercel.json, root and production alias. If recreating in a different account, import from GitHub using the settings above and replace links in submission fields after verifying them. Do not activate billing.

## 3. Optional Supabase Free workspace and publishing channel

1. This requires a project owner. Create a Free project, keep its database password private and wait for readiness. Dashboard → SQL Editor → New query. Paste the entire single file [202612290001_setup.sql](../supabase/migrations/202612290001_setup.sql). Run it once. Expect success, five public tables, the internal gali schema and two **private** buckets, evidence and models. It can be rerun. Do not add public evidence policies, service-role tokens or demo SQL data.
2. Authentication → URL Configuration. Set Site URL to `https://gali-sanket.vercel.app` and allow the production origin and `http://localhost:5173` for local testing. Enable Email/password and keep confirmation if desired. Confirm your own account using the provider's message. If the link fails correct the redirect, confirm in the provider and sign in manually. There is no universal login.
3. From Connect or Settings → API Keys take only the project URL and publishable key. In ignored `.env.local` add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY. Leave VITE_PUBLIC_MODEL_CHANNEL at gali-demo initially. Restart `npm run dev`. Open /workspace, create or sign into your own account, click Create workspace and enter a short name. Expect owner access. /model-center shows **Owner channel** plus a UUID. Copy that exact UUID to VITE_PUBLIC_MODEL_CHANNEL in .env.local. Never use another publisher's ID.
4. Vercel → Project → Settings → Environment Variables. Set those three VITE values in Production, then redeploy step 2. Vite embeds them at build time. Future model activations under this channel need no rebuild. If the public app says unconfigured, recheck the environment scope and redeploy. A new workspace deliberately starts without demo reports.
5. Use two private browser profiles and synthetic records. In profile B create an account and copy its member UUID from Workspace. In A use Add an existing member with that UUID and the intended role. No invitation is sent. As a resident save a synthetic report with a redacted synthetic photo and click Sync now. Check Settings for acknowledged. Check that another unassigned profile cannot access the issue or the private Storage URL. Use a separate owner workspace to confirm channel separation. In two authorized reviewer sessions load the same revision and submit different actions before refreshing. The second must enter conflict. On failure stop using the workspace for private material and inspect RLS, session and dashboard logs. No hosted integration test is implied by the local PostgreSQL results.

## 4. Optional Gemini

An authorized account is needed to check current free model availability and terms. In Google AI Studio select an eligible no-billing project and verify a model supporting structured generateContent in the model picker. Use no paid fallback. Set server-only Vercel Production values GEMINI_API_KEY, GEMINI_MODEL (bare supported model ID), SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, LLM_DAILY_REQUEST_LIMIT (for example 10) and ALLOW_EXTERNAL_LLM=true. Redeploy. Never use VITE_ for the API key. No provider call works without the SQL reservation layer.

Sign in, open New report and explicitly choose Ask Gemini with synthetic, non-identifying text. Inspect the provider label. A local proposal indicates fallback. Check access, model support, daily quota, Auth and the SQL migration before retrying. Set ALLOW_EXTERNAL_LLM=false and redeploy to disable. The shift planner is independent.

## 5. Import the Kaggle notebook

1. Run `npm run handoff` again after any new code commit. Kaggle → Code → New Notebook → File → Import Notebook. Select [GaliSanket_Kaggle.ipynb](../notebooks/GaliSanket_Kaggle.ipynb). Review [data terms](DATA_CARD.md). Your account controls consent, Internet and GPU allocation.
2. In Settings or Session options select **Internet on** and an available **GPU T4 x2** or another compatible accelerator. One device is used. Labels and availability may vary. No GPU means choose MODE = "smoke" for a CPU contract test, or wait for an accelerator. CPU smoke cannot yield a deployable detector.
3. Paste the exact commit in GALI_REPO_COMMIT in the first code cell or set that optional Kaggle Secret. No API secrets or repository token are needed. Blank resolves main once. For the released model use `9fdd8264eb70f908b5abc0618124d6712469953a`. Cell 2 uses ONNX 1.18.0 and ONNX Runtime 1.20.1 binary wheels even for the earlier checkout. Keep Torch and CUDA preinstalled. Leave MODE = "full", HOURS = 6, BATCH = 8, STRESS = False. Run all. Look for Pinned followed by your SHA, successful preflight and RUN_STATUS.json.
4. No dataset attachment is normally needed. The primary S3 URL returned 403 locally, and the built-in Figshare country-range fallback worked. If both fail, download [the publisher archive](https://ndownloader.figshare.com/files/38030910) separately, extract only RDD2022/India.zip and attach **India.zip** or the original **RDD2022_India.zip** as a private Kaggle input. Extracted India/train/images and India/train/annotations/xmls also work. Internet is still required for public source checkout and pretrained weights. Never substitute the unlabeled competition test set.

## 6. Save, validate and activate

- Save Version → Save & Run All after reviewing the settings. Keep outputs private. Check stages 0 through 10 in `/kaggle/working/gali-output/RUN_STATUS.json`. Preview the local annotation checks privately. Download only `/kaggle/working/gali-output/gali-model-bundle.zip` for release. Inspect the model card, license conditions, dataset hashes, class metrics, browser status not_run and files before publishing. Never upload last.pt, photos, notebook outputs or access tokens to Model center.
- If interrupted, attach your own last.pt privately and set RESUME to the exact /kaggle/input/.../last.pt path. The same output folder reuses last.pt automatically. Use the same SHA, dataset and batch size, with a longer HOURS if cumulative training time was exhausted. For out-of-memory reduce BATCH to 4 or 2, clear RESUME and choose a new OUT directory. An incompatible checkpoint requires a new directory. Never deserialize someone else’s checkpoint. If the environment fails an import, restart a fresh compatible Python 3.10–3.13 GPU image and rerun preflight. Do not replace the CUDA stack blindly.
- Hosted path. In the intended owner workspace open /model-center, choose the ZIP, click Validate bundle, wait for the browser receipt and check **trained_evaluated**, expected SHA, digest and canary agreement. Choose Activate only after reviewing the data rights. Open /evidence in a new private window and click Load & verify metrics. Match the bundle ID. Validate & roll back rechecks the previous bundle. If checks fail, retain manual mode, inspect runtime, model and hashes, and rerun export. Do not rename a smoke package. Static users skip activation here and use step 7.

## 7. Refresh, verify and submit yourself

On another machine install Node 22.x and Python 3.12, then run the setup below. In this workspace the tools are already installed. The release renderer uses local Chromium and FFmpeg. Use a clean tree for a release. The reviewed ZIP, ONNX and training revision are pinned in data/manifests/artifact.json. Review any future replacement independently before updating that record. A --dry-run validates and renders under .cache without publication. The full pipeline checks byte integrity and writes the pointer last. An import-only run marks the submission for refresh. Use a fresh clean revision for a subsequent full release.

```powershell
npm ci
npx playwright install chromium webkit
python -m venv .venv
.\.venv\Scripts\python -m pip install imageio-ffmpeg==0.6.0
npm run verify
```

Choose **one** release path. Do not use quotes around an entire npm command. For hosted activation keep the three public values in .env.local and use `npm run release:after-training -- --hosted`. This reads only the published channel. For static publishing after personal review, run the following with your ZIP path.

```powershell
npm run release:after-training -- "$HOME\Downloads\gali-model-bundle.zip" --commit --push
npx vercel deploy --prod --yes --scope gauravsrcs-projects
```

The optional flags consume one guarded commit. Omit both flags to prepare a local release only. If PowerShell strips npm flags use `node scripts/release.mjs --hosted` or `node scripts/release.mjs "$HOME\Downloads\gali-model-bundle.zip" --commit --push`. Static users should keep VITE_PUBLIC_MODEL_CHANNEL unset or gali-demo in production. For an import without rebuilding the pitch, `npm run artifacts:import -- "$HOME\Downloads\gali-model-bundle.zip"` is available. The complete release command already imports. Do not run both. A failed validation leaves publication blocked. Check the Python installation, FFmpeg subtitle availability, Chromium installation and free port 4328. Inspect submission/RELEASE.md, release-manifest.json, the MP4, captions and PDF page counts. Source HTML and PPTX are editable. The only video explicitly staged by the release command is the silent synthetic walkthrough. Raw recordings stay ignored.

Upload the reviewed MP4 to your chosen video account, paste its real URL in [SUBMISSION_FIELDS.md](../submission/SUBMISSION_FIELDS.md), and verify all three URLs in a private window. Upload the PDF format actually requested. Only the entrant should approve and submit the entry.

**Live event verification required.** The supplied [Unstop listing](https://unstop.com/hackathons/hack-uttar-pradesh-2026-riwa-creatives-1817499) calls the primary track Spatial Web & Smart Civic Infrastructure. The [organizer site](https://hackup-x-riwa.vercel.app/) and [content registry](https://github.com/riwacreatives/HACK_UP-X-RIWA/blob/main/new_website/CONTENT_REGISTRY.md) use other labels, including Open Innovation & Civic Tech for civic work and Creative Media & Spatial Web for track 4. Older descriptions conflict on dates and venues. Verify the live dropdown, time zone, submission window, eligibility, presentation requirements and venue before acting. No deadline correction, travel or submission is assumed.
