# SSDLite 320 · artifact v1

The detector suggests D00 longitudinal, D10 transverse, D20 alligator cracking and D40 pothole. Only manual observations update coverage. Do not infer depth, traffic, repair completion, structural adequacy or safety. Fine cracks are especially vulnerable to resizing.

**Training.** [Source](../ml/gali_cv/model.py) constructs a native five-class TorchVision head. The full path copies compatible weights from the original COCO builder, freezes batch normalization statistics and adds 0.25 × mean top-64 background cross entropy on valid empty images. AdamW updates the whole network. Fixed stretch handles box transforms. Brightness, contrast, occasional blur and JPEG recompression are used in fitting only. A trusted checkpoint includes optimizer, scaler, split hash, epoch order offset, RNGs, time and best weights. No bitwise GPU determinism is promised. See [data](DATA_CARD.md) and [evaluation](EVALUATION_PROTOCOL.md).

**Exact runtime.** Batch one, RGB [0,1], half-pixel bilinear stretch to 320, mean/std 0.5. Export FP32 opset 17 raw offsets [1,3234,4] and logits [1,3234,5]. XYXY anchors, coder weights 10/10/5/5, clipped exponent, five-way softmax with background excluded after normalization, score >.001, 300 candidates per class, NMS .55, maximum 300 results. XY axes scale independently. Pixel parity starts from identical decoded synthetic RGB. Device JPEG decoders and orientation handling can differ. Image-level maximum anchor softmax precedes display filtering. The UI emphasizes raw scores. It makes no probability assertion about unassessed or out-of-domain photos.

**Release.** The original ZIP is stored, flat, self-contained and limited to 32 MB. The runtime checks names, shapes, classes, parity, hashes and actual single-thread WASM execution. The download target is 25 MB. The browser stores a separate per-bundle receipt tied to ORT 1.23.2 and decoder v1. Pixel tolerance .0001, raw tensor tolerance .001 absolute + .001 relative. Trained packages require comparable native outputs and ≥90% box matches at IoU >.97, score difference <.002 and identical class. This tolerates tied-score ordering but cannot guarantee equivalent behavior on every input. Pure random initialization produced tied scores and incomparable final boxes. A one-step development exercise with two training images provided comparable logits. No training images enter the bundle. Channel owners must review provenance, file contents and usage terms. Checksums alone do not authenticate an author.

See [browser receipt](../data/manifests/runtime-validation.json) and [result registry](../data/manifests/model-result.json). The supplied T4 run used Python 3.13.16, Torch 2.11.0+cu130, TorchVision 0.26.0+cu130, ONNX 1.18.0 and Python ORT 1.20.1. Early stopping followed four validations without improvement. The raw ZIP retains its original browser status of `not_run`. The separate receipt records actual browser execution. No physical phone timing was measured.

**Decision limits.** D10 had only three calibration positives and eight test objects. No useful detection was demonstrated. Pothole and fine-crack sensitivity are limited. Display cutoffs default to the validation choices. The slider changes the preview only. The report retains up to ten raw boxes at the class cutoffs. Image presence fits use pre-filter maximum scores. They provide no box-level probability. Failed or cancelled requests leave manual observations intact.

## Current release

<!-- model-status -->
The completed training run has a separate browser release gate.
<!-- /model-status -->
