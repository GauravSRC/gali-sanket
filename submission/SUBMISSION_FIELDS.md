# GaliSanket · गली संकेत
**Team outlier** · Gaurav Singh, sole member · IIT (BHU), Varanasi

**Primary track** — Spatial Web & Smart Civic Infrastructure

**Alternate organizer wording** — Open Innovation & Civic Tech. Secondary capability is AI for Bharat through Hindi/Hinglish intake. Select by live name, never by track number alone.

**Short description**

A shift planner that weighs reported road concerns against uninspected streets, prices each visit in minutes and records the evidence behind every review.

**150-word summary**

GaliSanket helps a supervisor decide which road concerns and uninspected streets one crew should visit during a limited shift. Repeated reports can describe the same defect. Streets without recent observations remain unknown. The planner keeps these queues separate, reserves time for mandatory visits, and samples coverage gaps before ranking opportunities. All comparisons include travel, field service, and the selected route endpoint. A bilingual interface supports editable Hindi, Hinglish, and English intake. Inspectors can record observations offline, reload the application, and review the evidence trail. A human reviewer decides whether to request action or reopen a record. The public demonstration uses six illustrative zones and requires no account. Paired simulations show that reserving exploration can improve recent coverage while reducing immediate findings. Optional private workspaces and a browser detector extend the workflow. Our proposed next step is a consenting campus pilot measuring travel, evidence quality, and missed visits before wider adoption.

**Full description**

A facilities supervisor has a crew and a closing time. Complaint volume alone can crowd out streets with missing observations. GaliSanket links compatible reports, keeps unknown condition explicit and estimates the incremental time needed to visit each checkpoint. Supervisors can enforce required tasks, vary exploration, reorder stops and see what was displaced. The crew records a scoped observation and can work offline. A repair claim goes back to human review. The prototype does not dispatch work or certify engineering quality.

**Novelty**

Directly compare a seeded coverage reserve with complaint-first and five other decision rules on one directed road network. Separate scheduling intent from completed coverage. Inspect costs and losses at the same budget.

**Stack**

React, TypeScript, Vite, web workers, Dexie, SVG, Zod, Vitest, Playwright, optional Supabase and Gemini, PyTorch/TorchVision, ONNX Runtime Web and Vercel.

**Built and proposed**

The running local-first prototype includes both queues, route comparisons, multilingual text intake, offline evidence capture, human review, a simulation registry and model validation. Connected adapters require configuration. Proposed work includes a consenting campus pilot, real network validation, measured service times and an independent privacy review.

**Repository** — https://github.com/GauravSRC/gali-sanket

**Demo** — https://gali-sanket.vercel.app/demo

**Video URL** — Paste the actual public link after upload.

**YouTube title**

GaliSanket | Which street needs a visit next? | Hack Uttar Pradesh 2026

**YouTube description**

Team outlier · Gaurav Singh · IIT (BHU), Varanasi. A silent, captioned walkthrough of shift planning, equal-budget comparisons, an offline inspection and a human review. The evidence screen shows internal RDD2022 India measurements. All map incidents are illustrative. Planner measurements are simulated. The conflict example is a rehearsal. Independent prototype with no government affiliation. Try https://gali-sanket.vercel.app/demo and see https://github.com/GauravSRC/gali-sanket for the code and evidence.

**Evaluation evidence**

Across 8,100 simulated runs, the 20% policy averaged 47.3% recent coverage and 1.80 findings per shift. Complaint first averaged 44.9% and 2.07 at matched budgets. The gain in coverage came with fewer immediate discoveries.

**Limitations**

One crew on a schematic graph. Public data and simulated incidents do not establish field impact. Cracks and potholes can be missed. The model cannot certify a repair or road safety. Connected services need separate account testing.

**Detector status**

<!-- model-status -->
India holdout · 677 images · AP50 15.25% · mAP@50:95 5.33%. D10 AP50 0.00%. 113 of 368 negative images triggered false alarms. All findings require human review.
<!-- /model-status -->
