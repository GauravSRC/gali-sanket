"""VOC ingestion. Unsupported-only and invalid annotations stay outside supervision."""
from pathlib import Path
from collections import Counter
import xml.etree.ElementTree as ET
import hashlib, random, json, io
from PIL import Image, ImageEnhance, ImageFilter, ImageDraw
import numpy as np
import torch
from .source import sha

CLASSES=["background","D00","D10","D20","D40"]
def parse(path,w,h):
    if not path.exists(): return "missing",[],[]
    try:
        root=ET.parse(path).getroot()
        if root.tag!="annotation": raise ValueError()
        names=[]; boxes=[]
        for obj in root.findall("object"):
            name=obj.findtext("name").strip()
            names.append(name)
            xy=[int(float(obj.findtext("bndbox/"+k))) for k in ("xmin","ymin","xmax","ymax")]
            x,y,X,Y=xy
            if not (0<=x<=X<=w and 0<=y<=Y<=h and X>max(0,x-1) and Y>max(0,y-1)): raise ValueError()
            if name in CLASSES[1:]: boxes.append([max(0,x-1),max(0,y-1),X,Y,CLASSES.index(name)])
        return ("positive" if boxes else "unsupported" if names else "empty"),boxes,names
    except (ValueError,AttributeError,ET.ParseError,TypeError,OverflowError):
        return "malformed",[],[]

def audit(root,out,country="India",seed=267):
    out.mkdir(exist_ok=True,parents=True)
    photos=sorted(p for p in root.rglob("*") if p.suffix.lower() in (".jpeg",".jpg") and 'train' in p.parts)
    xml={}
    for p in sorted(root.rglob("*.xml")):
        if 'train' not in p.parts:continue
        if p.stem in xml:raise ValueError(f"Ambiguous annotation name {p.stem}")
        xml[p.stem]=p
    if not photos: raise RuntimeError("Expected India/train/images/*.jpg with train/annotations/xmls")
    rows=[];counts=Counter();fingerprints=[];parent=[];digests={}
    def find(a):
        while parent[a]!=a:
            parent[a]=parent[parent[a]]
            a=parent[a]
        return a
    for p in photos:
        try:
            with Image.open(p) as im:
                w,h=im.size
                im.draft("L",(64,64))
                gray=np.asarray(im.convert("L").resize((9,8)))
                code=int.from_bytes(np.packbits(gray[:,1:]>gray[:,:-1]).tobytes(),"big")
        except OSError:
            counts["broken_image"]+=1; continue
        state,boxes,names=parse(xml.get(p.stem,p.with_suffix(".xml")),w,h)
        counts[state]+=1
        if state not in ("positive","empty"):continue
        digest=sha(p);i=len(rows);parent.append(i)
        if digest in digests: counts["exact_duplicates"]+=1;parent[i]=find(digests[digest])
        digests[digest]=i
        for j,f in enumerate(fingerprints):
            if (code^f).bit_count()<=4:parent[find(i)]=find(j)
        fingerprints.append(code)
        rows.append(dict(path=str(p),name=p.name,country=country,hash=digest,boxes=boxes,labels=names,state=state))
    groups=sorted(set(find(i) for i in parent))
    random.Random(seed).shuffle(groups)
    splits={g:("stress" if country!="India" else "train" if k<len(groups)*.7 else "val" if k<len(groups)*.8 else "cal" if k<len(groups)*.9 else "test") for k,g in enumerate(groups)}
    for i,row in enumerate(rows):row.update(group=find(i),split=splits[find(i)])
    summary=dict(audit=dict(counts),groups=len(groups),country=country,seed=seed,splits={})
    for split in sorted(set(splits.values())):
        subset=[r for r in rows if r["split"]==split]
        summary["splits"][split]=dict(images=len(subset),groups=len(set(r["group"] for r in subset)),classes=dict(Counter(n for r in subset for n in r["labels"])),empty=sum(not r["boxes"] for r in subset))
    clean=[{k:v for k,v in r.items() if k!="path"} for r in rows]
    summary["hash"]=hashlib.sha256(json.dumps(clean,sort_keys=True).encode()).hexdigest()
    (out/"splits.json").write_text(json.dumps(clean))
    (out/"split_manifest_summary.json").write_text(json.dumps(summary,indent=2))
    for i,r in enumerate([x for x in rows if x["split"]=="train"][:3]):
        with Image.open(r["path"]) as img:
            draw=ImageDraw.Draw(img)
            for box in r["boxes"]:draw.rectangle(box[:4],outline="red",width=3)
            img.thumbnail((420,420));img.save(out/f"private_check_{i}.jpg")
    return rows,summary

class Images(torch.utils.data.Dataset):
    def __init__(self,rows,split):self.rows=[r for r in rows if r["split"]==split];self.train=split=="train"
    def __len__(self):return len(self.rows)
    def __getitem__(self,i):
        row=self.rows[i]
        with Image.open(row["path"]) as src:im=src.convert("RGB")
        if self.train:
            im=ImageEnhance.Brightness(im).enhance(random.uniform(.83,1.17))
            im=ImageEnhance.Contrast(im).enhance(random.uniform(.9,1.1))
            if random.random()<.1:im=im.filter(ImageFilter.GaussianBlur(.55))
            if random.random()<.1:
                b=io.BytesIO();im.save(b,"JPEG",quality=68);im=Image.open(b).convert("RGB")
        arr=torch.tensor(row["boxes"],dtype=torch.float32).reshape(-1,5)
        return torch.from_numpy(np.array(im)).permute(2,0,1).float()/255,{"boxes":arr[:,:4],"labels":arr[:,4].long()}
