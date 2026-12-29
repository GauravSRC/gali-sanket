"""Class-aware greedy matching and 101-point interpolated AP. Scores use fixed pre-NMS aggregation."""
import numpy as np
import torch
from torchvision.ops import box_iou
from .data import CLASSES

@torch.no_grad()
def predict(net,ds,device):
    net.eval()
    rows=[]
    cache=[]
    hook=net.head.register_forward_hook(lambda m,args,out:cache.append(out["cls_logits"].float().softmax(-1).amax(1)[0].cpu().numpy()))
    try:
        for i in range(len(ds)):
            x,t=ds[i];p=net([x.to(device)])[0]
            rows.append(dict(group=ds.rows[i]["group"],raw=cache.pop(),truth=t["labels"].numpy(),pred=p["labels"].cpu().numpy(),score=p["scores"].cpu().numpy(),ious=box_iou(p["boxes"].cpu(),t["boxes"]).numpy()))
    finally:hook.remove()
    return rows

def match(rows,c,iou=.5):
    n=0;data=[]
    for r in rows:
        gold=np.where(r["truth"]==c)[0].tolist(); n+=len(gold)
        for j in sorted(np.where(r["pred"]==c)[0],key=lambda j:-float(r["score"][j])):
            k=max(gold,key=lambda k:r["ious"][j,k],default=None)
            hit=k is not None and r["ious"][j,k]>=iou
            if hit:gold.remove(k)
            data.append((float(r["score"][j]),int(hit),r["group"]))
    return n,sorted(data,key=lambda x:-x[0])
def curve(n,data):
    tp=np.cumsum([x[1] for x in data])
    precision=tp/np.arange(1,len(data)+1);recall=tp/max(n,1)
    return precision,recall,2*tp/(np.arange(1,len(data)+1)+n)
def ap(n,data):
    if not n:return None
    p,r,_=curve(n,data)
    return float(np.mean([p[r>=x].max(initial=0.) for x in np.linspace(0,1,101)]))
def mean(vals):
    valid=[v for v in vals if v is not None]
    return float(np.mean(valid)) if valid else None
def score(rows):
    return mean([ap(*match(rows,c)) for c in range(1,5)])
def sigmoid(x):return 1/(1+np.exp(-np.clip(x,-40,40)))
def fit(val,cal):
    cfg={"status":"uncalibrated","classes":{}}
    for c,name in enumerate(CLASSES[1:],1):
        n,data=match(val,c);f=curve(n,data)[2]
        # A score cutoff includes the entire tie, never a prefix of tied boxes.
        ends=[i for i,d in enumerate(data) if i+1==len(data) or d[0]!=data[i+1][0]]
        threshold=data[max(ends,key=lambda i:f[i])][0] if n and ends and f.max()>0 else .5
        y=np.array([c in r["truth"] for r in cal],float)
        x=np.array([r["raw"][c] for r in cal],float)
        weights=None
        if min(y.sum(),len(y)-y.sum())>=20 and len(y)>=100:
            # Regularized 2-parameter logistic fit with bounded Newton steps.
            X=np.column_stack([x,np.ones(len(x))]);b=np.zeros(2)
            for _ in range(40):
                p=sigmoid(X@b);h=X.T@((p*(1-p))[:,None]*X)+np.eye(2)*.01
                b-=np.clip(np.linalg.solve(h,X.T@(p-y)+.01*b),-2,2)
            if b[0]>0:
                weights=b.tolist();cfg["status"]="per_class"
        cfg["classes"][name]=dict(threshold=threshold,weights=weights,n=len(y),positive=int(y.sum()))
    return cfg

def evaluate(rows,cfg):
    out={};aps=[];first=[]
    groups=sorted(set(r["group"] for r in rows))
    rng=np.random.default_rng(267)
    for c,name in enumerate(CLASSES[1:],1):
        n,data=match(rows,c)
        values=[ap(*match(rows,c,round(i,2))) for i in np.arange(.5,1,.05)]
        aps.extend(values);first.append(values[0])
        threshold=cfg["classes"][name]["threshold"]
        chosen=[x for x in data if x[0]>=threshold]
        tp=sum(x[1] for x in chosen)
        item=dict(truth=n,predictions=len(chosen),tp=tp,fp=len(chosen)-tp,fn=n-tp,precision=tp/max(len(chosen),1),recall=tp/n if n else None,f1=2*tp/(n+len(chosen)) if n else None,AP50=values[0],mAP=mean(values))
        by={g:[0,0] for g in groups}
        for r in rows:by[r["group"]][1]+=int((r["truth"]==c).sum())
        for _,hit,g in chosen:by[g][0]+=hit
        if n:
            a=np.array(list(by.values()))
            s=a[rng.integers(len(a),size=(500,len(a)))].sum(1);s=s[s[:,1]>0]
            item["group_recall_95"]=np.quantile(s[:,0]/s[:,1],[.025,.975]).tolist()
        y=np.array([int(c in r["truth"]) for r in rows])
        weights=cfg["classes"][name]["weights"]
        if weights:
            p=sigmoid(np.array([r["raw"][c] for r in rows])*weights[0]+weights[1])
            bins=[];ece=0
            for i in range(10):
                mask=np.minimum(9,(p*10).astype(int))==i
                if mask.any():
                    bins.append([i,int(mask.sum()),float(p[mask].mean()),float(y[mask].mean())])
                    ece+=mask.mean()*abs(bins[-1][2]-bins[-1][3])
            order=np.argsort(-abs(p-.5));errors=((p>.5)!=y)[order]
            item["calibration"]=dict(brier=float(np.mean((p-y)**2)),ece=float(ece),reliability=bins,selective_error=[[q,float(errors[:max(1,int(q*len(y)))].mean())] for q in [.25,.5,.75,1]])
        out[name]=item
    neg=[r for r in rows if not len(r["truth"])]
    false=sum(any(s>=cfg["classes"][CLASSES[c]]["threshold"] for c,s in zip(r["pred"],r["score"])) for r in neg)
    return dict(summary=dict(mAP=mean(aps),AP50=mean(first),images=len(rows),groups=len(groups),negatives=len(neg),false_alarm_images=false),classes=out)
