"""Verify a reviewed release ZIP against the source approval and Python runtime."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
from zipfile import ZipFile

import numpy as np
import onnx
import onnxruntime as ort
import torch
from gali_cv.model import model


def check(path):
    approved = json.loads(Path("data/manifests/artifact.json").read_text())["approved"]
    assert path.stat().st_size <= 32_000_000
    assert sha256(path.read_bytes()).hexdigest() == approved["bundle"]
    with ZipFile(path) as archive:
        assert archive.testzip() is None and len(archive.namelist()) == 11
        def read(name):
            return json.loads(archive.read(name))
        m = read("manifest.json")
        assert m["sha"] == approved["trainingSource"]
        assert m["status"] == "trained_evaluated" and m["schema"] == 1
        assert m["classes"] == ["background", "D00", "D10", "D20", "D40"]
        assert set(archive.namelist()) == set(m["files"]) | {"manifest.json"}
        for name, meta in m["files"].items():
            data = archive.read(name)
            assert len(data) == meta["bytes"] and sha256(data).hexdigest() == meta["sha256"]
        assert read("metrics.json")["summary"] == m["metrics"]
        assert read("split_manifest_summary.json")["hash"] == m["split"]
        assert read("parity.json")["python"] == "passed"
        weights = archive.read("model.onnx")
        assert sha256(weights).hexdigest() == approved["model"]
        graph = onnx.load_model_from_string(weights)
        assert all(t.data_location != onnx.TensorProto.EXTERNAL for t in graph.graph.initializer)
        onnx.checker.check_model(graph)
        session = ort.InferenceSession(weights, providers=["CPUExecutionProvider"])
        assert session.get_inputs()[0].shape == [1, 3, 320, 320]
        assert [o.shape for o in session.get_outputs()] == [[1,3234,4],[1,3234,5]]
        sample, expected = read("canary_inputs.json"), read("canary_expected.json")
        torch.set_num_threads(2)
        native = model().eval()
        rgb = torch.tensor(sample["pixels"]).view(sample["height"], sample["width"], 3)
        images = native.transform([rgb.permute(2,0,1).float()/255])[0]
        x = images.tensors
        np.testing.assert_allclose(x.flatten()[::101].numpy(), expected["tensor"], atol=1e-4,rtol=1e-4)
        out = session.run(["offsets","logits"], {"image": x.numpy()})
        for name, value in zip(("offsets","logits"),out):
            np.testing.assert_allclose(value.flatten(),expected[name],atol=.001,rtol=.001)
        anchors = torch.tensor(read("anchors.json"))
        with torch.no_grad():
            generated = native.anchor_generator(images,list(native.backbone(x).values()))[0]
            torch.testing.assert_close(generated,anchors)
            det = native.postprocess_detections(dict(bbox_regression=torch.from_numpy(out[0]),
                cls_logits=torch.from_numpy(out[1])), [anchors], images.image_sizes)
            result = native.transform.postprocess(det,images.image_sizes,[(sample["height"],sample["width"])])[0]
        from torchvision.ops import box_iou
        overlap = box_iou(torch.tensor(expected["boxes"]),result["boxes"])
        matches=0
        for i,(label,score) in enumerate(zip(expected["labels"],expected["scores"])):
            options=(result["labels"]==label) & ((result["scores"]-score).abs()<.002) & (overlap[i]>.97)
            if options.any():
                overlap[:,int(torch.argmax(overlap[i]*options))]=0
                matches+=1
        assert matches >= .9*max(len(result["boxes"]),len(expected["boxes"])) > 0
        print("Verified approved ZIP, graph, anchors, Python ORT and native box matches",matches)


if __name__ == "__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("zip",type=Path)
    check(parser.parse_args().zip)
