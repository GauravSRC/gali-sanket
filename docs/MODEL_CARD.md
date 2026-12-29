# SSDLite 320 · artifact v1

The detector suggests D00 longitudinal, D10 transverse, D20 alligator cracking and D40 pothole. Only manual observations update coverage. Do not infer depth, traffic, repair completion, structural adequacy or safety. Fine cracks are especially vulnerable to resizing.

**Training.** [Source](../ml/gali_cv/model.py) constructs a native five-class TorchVision head. The full path copies compatible weights from the original COCO builder, freezes batch normalization statistics and adds 0.25 × mean top-64 background cross entropy on valid empty images. AdamW updates the whole network. Fixed stretch handles box transforms. Brightness, contrast, occasional blur and JPEG recompression are used in fitting only. A trusted checkpoint includes optimizer, scaler, split hash, epoch order offset, RNGs, time and best weights. No bitwise GPU determinism is promised. See [data](DATA_CARD.md) and [evaluation](EVALUATION_PROTOCOL.md).

**Exact runtime.** Batch one, RGB [0,1], half-pixel bilinear stretch to 320, mean/std 0.5. Export FP32 opset 17 raw offsets [1,3234,4] and logits [1,3234,5]. XYXY anchors, coder weights 10/10/5/5, clipped exponent, five-way softmax with background excluded after normalization, score >.001, 300 candidates per class, NMS .55, maximum 300 results. XY axes scale independently. Pixel parity starts from identical decoded synthetic RGB. Device JPEG decoders and orientation handling can differ. Image-level maximum anchor softmax precedes display filtering. The UI emphasizes raw scores. It makes no probability assertion about unassessed or out-of-domain photos.

**Release.** The original ZIP is stored, flat, self-contained and limited to 32 MB. The runtime checks names, shapes, classes, parity, hashes and actual single-thread WASM execution. The download target is 25 MB. The browser stores a separate per-bundle receipt tied to ORT 1.23.2 and decoder v1. Pixel tolerance .0001, raw tensor tolerance .001 absolute + .001 relative. Trained packages require comparable native outputs and ≥90% box matches at IoU >.97, score difference <.002 and identical class. This tolerates tied-score ordering but cannot guarantee equivalent behavior on every input. Pure random initialization produced tied scores and incomparable final boxes. A one-step development exercise with two training images provided comparable logits. No training images enter the bundle. Channel owners must review provenance, file contents and usage terms. Checksums alone do not authenticate an author.

See [browser receipt](../data/manifests/runtime-validation.json) and [result registry](../data/manifests/model-result.json). The supplied T4 run used Python 3.13.16, Torch 2.11.0+cu130, TorchVision 0.26.0+cu130, ONNX 1.18.0 and Python ORT 1.20.1. Early stopping followed four validations without improvement. The raw ZIP retains its original browser status of `not_run`. The separate receipt records actual browser execution. No physical phone timing was measured.

**Decision limits.** D10 had only three calibration positives and eight test objects. No useful detection was demonstrated. Pothole and fine-crack sensitivity are limited. Display cutoffs default to the validation choices. The slider changes the preview only. The report retains up to ten raw boxes at the class cutoffs. Image presence fits use pre-filter maximum scores. They provide no box-level probability. Failed or cancelled requests leave manual observations intact.

## Current release

<!-- model-status -->
**India holdout · 677 images · AP50 15.25% · mAP@50:95 5.33%. D10 AP50 0.00%.**

The grouped RDD2022 test contains 631 groups. At the class cutoffs, 113 of 368 negative images triggered a false alarm. A human must check every suggestion.

Training source `9fdd8264eb70f908b5abc0618124d6712469953a` · best validation epoch 10 of 14 completed. Browser parity matched 300/300 native boxes. This checks implementation consistency only.

| Label | Test boxes | Selected predictions | AP50 | Raw cutoff | Presence fit |
|---|---:|---:|---:|---:|---|
| D00 | 149 | 117 | 8.80% | 0.2975 | Yes |
| D10 | 8 | 0 | 0.00% | 0.5000 | No |
| D20 | 199 | 196 | 43.92% | 0.3609 | Yes |
| D40 | 253 | 277 | 8.28% | 0.2076 | Yes |


WASM · 1 thread · startup 399.9 ms · first inference 94.3 ms · 5 warm inferences, median 76.0 ms and p95 80.2 ms. Desktop Chromium canary only.

ZIP `e8981921be74b3f15adb6b3b5d14b63fd536f90559e6fd612b6b04d6910263d4`

ONNX `83135229fd7bde76a3105b799f3a374311d4d22ff0715cc96255dc927422ac5f`
<!-- /model-status -->
