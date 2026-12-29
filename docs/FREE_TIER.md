# Free demonstration assumptions

Recheck each dashboard before enabling an integration. This deployment uses a Vercel Hobby project, a public GitHub repository, local synthetic data and browser compute. No billing or paid worker was enabled. It requires no external map API or OpenAI account.

- [Vercel Hobby](https://vercel.com/docs/plans/hobby) is for personal noncommercial use. At review the plan table listed 100 GB of fast transfer and four active CPU hours included. Monitor Usage and [function limits](https://vercel.com/docs/functions/limitations). Inference stays in the browser. A fresh model download consumes bandwidth per client. [Node 22.x](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) is configured in this project.
- [Supabase Free](https://supabase.com/pricing) listed 500 MB database, 1 GB file storage and 5 GB egress. Pilot photos and repeated model downloads can exhaust these. Keep the public demo local. Free projects may pause. Inspect current Usage before inviting anyone.
- [Gemini limits](https://ai.google.dev/gemini-api/docs/rate-limits) vary by account, model and tier. Keep external calls disabled by default. Use only a no-billing project, inspect model access first and stop on quota failure. Review data terms before using any sensitive free-tier service.
- [Kaggle notebooks](https://www.kaggle.com/docs/notebooks) expose account-dependent accelerators, time, disk and Internet permissions. The six-hour setting is a job budget, never a promise of quota.
- A commercial deployment would require appropriate hosting, privacy, procurement and operational review. No paid fallback is selected automatically.
