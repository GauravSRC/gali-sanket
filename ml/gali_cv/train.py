import time, os, torch, random
import numpy as np
from .model import model,train_mode
from .data import Images
from .metrics import predict,score

def train(rows,out,identity,limit,resume=None,epochs=24,batch=8):
    if not torch.cuda.is_available():raise RuntimeError("Full mode requires a Kaggle GPU accelerator")
    start=time.monotonic()
    ds=Images(rows,"train");val=Images(rows,"val")
    if not ds or not val:raise ValueError("Insufficient grouped data")
    dtype=torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16
    manifest=dict(split=identity,version=1,model="ssdlite320-5-hard64",optimizer="AdamW",batch=batch,precision=str(dtype),torch=str(torch.__version__))
    ck=out/"last.pt"
    resume=ck if ck.exists() else resume
    state=None
    if resume:
        # Only trusted, self-generated local training state. Never part of a release.
        state=torch.load(resume,map_location="cpu",weights_only=False)
        if state["manifest"]!=manifest:
            raise RuntimeError("Incompatible checkpoint. Use a new output run directory without --resume.")
    net=model(pretrained=not state).cuda()
    opt=torch.optim.AdamW(net.parameters(),lr=.00035,weight_decay=.0001)
    enabled=dtype==torch.float16
    scaler=(torch.amp.GradScaler("cuda", enabled=enabled) if hasattr(torch.amp, "GradScaler")
            else torch.cuda.amp.GradScaler(enabled=enabled))
    if state:
        net.load_state_dict(state["net"]);opt.load_state_dict(state["opt"]);scaler.load_state_dict(state["scaler"])
        random.setstate(state["python"]);torch.set_rng_state(state["rng"]);torch.cuda.set_rng_state_all(state["cuda"]);np.random.set_state(state["numpy"])
    else:state=dict(epoch=0,offset=0,best=-1,stale=0,used=0,history=[],manifest=manifest)
    before=state["used"]
    def elapsed():return before+time.monotonic()-start
    def save():
        state.update(net=net.state_dict(),opt=opt.state_dict(),scaler=scaler.state_dict(),python=random.getstate(),rng=torch.get_rng_state(),cuda=torch.cuda.get_rng_state_all(),numpy=np.random.get_state(),used=elapsed())
        torch.save(state,ck.with_suffix(".tmp"));os.replace(ck.with_suffix(".tmp"),ck)
    while state["epoch"]<epochs and state["stale"]<4 and elapsed()<limit:
        epoch=state["epoch"]
        order=torch.randperm(len(ds),generator=torch.Generator().manual_seed(267+epoch)).tolist()
        train_mode(net)
        for j in range(state["offset"],len(ds),batch):
            if elapsed()>=limit:save();break
            items=[ds[k] for k in order[j:j+batch]]
            imgs=[x.cuda() for x,_ in items];targets=[{k:v.cuda() for k,v in t.items()} for _,t in items]
            opt.zero_grad(set_to_none=True)
            with torch.autocast("cuda",dtype=dtype):
                loss=sum(net(imgs,targets).values())
            if not torch.isfinite(loss):
                with torch.autocast("cuda",enabled=False):loss=sum(net(imgs,targets).values())
                if not torch.isfinite(loss):raise RuntimeError("Nonfinite FP32 loss")
            scaler.scale(loss).backward();scaler.step(opt);scaler.update()
            state["offset"]=j+len(items)
            if (j//batch)%100==0:save()
        if state["offset"]<len(ds):break
        quality=score(predict(net,val,"cuda"))
        if quality is None:raise RuntimeError("No validation positives")
        state["history"].append(dict(epoch=epoch+1,val_ap50=quality,seconds=elapsed()))
        print(state["history"][-1],flush=True)
        if quality>state["best"]:
            state.update(best=quality,stale=0,weights={k:v.detach().cpu().clone() for k,v in net.state_dict().items()})
        else:state["stale"]+=1
        state.update(epoch=epoch+1,offset=0);save()
    if "weights" not in state:raise RuntimeError("No completed validation epoch. Resume last.pt with a longer budget.")
    net.load_state_dict(state["weights"])
    return net,state["history"]
