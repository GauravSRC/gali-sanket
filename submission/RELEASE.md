# Release report

**India holdout · 677 images · AP50 15.25% · mAP@50:95 5.33%. D10 AP50 0.00%.**

The grouped RDD2022 test contains 631 groups. At the class cutoffs, 113 of 368 negative images triggered a false alarm. A human must check every suggestion.

Training source `9fdd8264eb70f908b5abc0618124d6712469953a` · best validation epoch 10 of 14 completed. Browser parity matched 300/300 native boxes. This checks implementation consistency only.

Application source `3acdf07c66bd4644b30fe96aa5213573476b745c`. The packaging commit follows this revision. 161.92-second silent walkthrough with burned-in captions. Synthetic incidents only. See [manifest](release-manifest.json) for digests and the WASM receipt.

Static model packaged for Vercel. Deployment and video upload are separate actions.
