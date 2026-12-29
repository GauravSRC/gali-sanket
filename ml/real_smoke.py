"""CPU integration exercise with two training images. No validation or test labels consumed."""
import json,torch
from pathlib import Path
from gali_cv.model import model,train_mode
from gali_cv.data import Images, audit
from gali_cv.source import acquire
from gali_cv.export import package
torch.set_num_threads(2);torch.manual_seed(267)
root=Path(".cache")
if not (root/"audit/splits.json").exists():
    location,_=acquire(root/"rdd",root/"attached")
    audit(location,root/"audit")
rows=json.loads((root/"audit/splits.json").read_text())
rows=[next(r for r in rows if r["state"]==key and r["split"]=="train") for key in ("positive","empty")]
for r in rows:r["path"]=str(next((root/"rdd/India").rglob(r["name"])))
ds=Images(rows,"train");batch=[ds[i] for i in range(2)]
net=train_mode(model(True))
opt=torch.optim.AdamW(net.parameters(),lr=.0001)
losses=net([x for x,_ in batch],[y for _,y in batch])
loss=sum(losses.values());assert torch.isfinite(loss);loss.backward();opt.step()
print("Smoke loss",float(loss.detach()))
print(package(net,root/"real-smoke",{"status":"not_evaluated"},{"status":"uncalibrated"},{"hash":"smoke"},{"name":"Two training images · internal testing only"},samples=[x for x,_ in batch]))
