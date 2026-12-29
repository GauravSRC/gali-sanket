import torch, torchvision, onnx, onnxruntime as ort
from torchvision.models.detection.image_list import ImageList
from .model import Heads
from .data import CLASSES
from .source import sha
from pathlib import Path
import numpy as np
import json, inspect, zipfile, subprocess, datetime as dt

def package(net,root,metrics,calibration,split,source,trained=False,run="smoke",samples=None):
    folder=root/"bundle";folder.mkdir(exist_ok=True,parents=True)
    def put(name,data):
        (folder/name).write_text(json.dumps(data,allow_nan=False,separators=(",",":")),encoding="utf8")
    net=net.cpu().eval()
    heads=Heads(net).eval()
    pix=(np.arange(13*7*3)*73%251).astype("uint8").reshape(7,13,3)
    tensor=torch.from_numpy(pix).permute(2,0,1).float()/255
    image=net.transform([tensor])[0]
    x=image.tensors
    assert list(x.shape)==[1,3,320,320]
    path=folder/"model.onnx"
    opts={"dynamo":False} if "dynamo" in inspect.signature(torch.onnx.export).parameters else {}
    if "external_data" in inspect.signature(torch.onnx.export).parameters:opts["external_data"]=False
    with torch.no_grad():
        torch.onnx.export(heads,x,path,input_names=["image"],output_names=["offsets","logits"],opset_version=17,**opts)
        graph=onnx.load(path,load_external_data=False)
        assert not any(p.data_location==onnx.TensorProto.EXTERNAL for p in graph.graph.initializer)
        onnx.checker.check_model(graph)
        anchors=net.anchor_generator(image,list(net.backbone(x).values()))
        offsets,logits=heads(x)
        native=net([tensor])[0]
    assert offsets.shape==(1,len(anchors[0]),4) and logits.shape[-1]==5
    runtime=ort.InferenceSession(str(path),providers=["CPUExecutionProvider"])
    def compare(inp,ref):
        got=runtime.run(None,{"image":inp.numpy()})
        errors=[]
        for a,b in zip(got,ref):
            np.testing.assert_allclose(a,b.detach().numpy(),atol=.001,rtol=.001)
            errors.append(float(np.max(np.abs(a-b.detach().numpy()))))
        return errors
    errors=compare(x,(offsets,logits))
    checks=[]
    for sample in samples or []:
        inp=net.transform([sample])[0].tensors
        with torch.no_grad():checks.append(compare(inp,heads(inp)))
    put("anchors.json",anchors[0].tolist())
    put("canary_inputs.json",dict(width=13,height=7,pixels=pix.flatten().tolist()))
    put("canary_expected.json",dict(tensor=x.flatten()[::101].tolist(),offsets=offsets.flatten().tolist(),logits=logits.flatten().tolist(),boxes=native["boxes"].tolist(),labels=native["labels"].tolist(),scores=native["scores"].tolist()))
    parity=dict(python="passed",browser="not_run",max_absolute=errors,sample_raw_errors=checks,atol=.001,rtol=.001,torch=torch.__version__,torchvision=torchvision.__version__,ort=ort.__version__)
    put("parity.json",parity)
    for name,item in [("metrics",metrics),("calibration",calibration),("split_manifest_summary",split),("data_sources",source)]:put(name+".json",item)
    status="trained_evaluated" if trained else "smoke_untrained"
    (folder/"model_card.md").write_text(f"# GaliSanket SSDLite 320\n{status}. Four surface classes. May miss fine cracks. Never certify safety or repair. Internal grouped RDD2022 holdout only for trained runs. See metrics.json and parity.json.\n")
    files={p.name:dict(bytes=p.stat().st_size,sha256=sha(p)) for p in folder.iterdir() if p.name!="manifest.json"}
    decoder=dict(weights=list(net.box_coder.weights),clip=net.box_coder.bbox_xform_clip,score=net.score_thresh,nms=net.nms_thresh,topK=net.topk_candidates,max=net.detections_per_img)
    put("manifest.json",dict(schema=1,version="ssd320-v1",runtime="1.23.2/v1",status=status,run=run,sha=subprocess.check_output(["git","rev-parse","HEAD"],text=True).strip(),created=dt.datetime.now(dt.timezone.utc).isoformat(),classes=CLASSES,input=dict(name="image",shape=[1,3,320,320],dtype="float32",resize="bilinear-half-pixel-stretch",rgb=True,mean=.5,std=.5),outputs={"offsets":list(offsets.shape),"logits":list(logits.shape),"dtype":"float32"},decoder=decoder,aggregation="max-anchor-softmax-v1",files=files,calibration=calibration["status"],metrics=metrics.get("summary"),dataset=source,split=split.get("hash"),limitations=["Tiny cracks and domain shift","No physical safety inference"],licenses={"torchvision":"BSD-3-Clause","data":"Arya et al. RDD2022 Figshare 21431547 v1. Review image terms.","weights":"Project output. Confirm upstream reuse rights before publishing.","runtime":"MIT"}))
    bundle=root/"gali-model-bundle.zip"
    with zipfile.ZipFile(bundle,"w",compression=zipfile.ZIP_STORED) as z:
        for f in sorted(folder.iterdir()):z.write(f,f.name)
    if bundle.stat().st_size>32000000:raise RuntimeError("Bundle exceeds 32 MB guard")
    with zipfile.ZipFile(bundle) as z:assert z.testzip() is None
    return bundle
