"""Execute the notebook pipeline in a fresh process."""
import argparse,json,random,shutil,sys,subprocess,time,traceback
from pathlib import Path
import numpy as np
import torch,torchvision
from gali_cv.source import acquire,sha
from gali_cv.data import audit,Images
from gali_cv.train import train
from gali_cv.model import model,negative
from gali_cv.metrics import predict,fit,evaluate
from gali_cv.export import package

p=argparse.ArgumentParser()
p.add_argument("--mode",choices=["smoke","full"],default="smoke")
p.add_argument("--out",type=Path,default=Path("gali-output"))
p.add_argument("--attached",type=Path,default=Path("/kaggle/input"))
p.add_argument("--resume",type=Path)
p.add_argument("--hours",type=float,default=6)
p.add_argument("--batch",type=int,default=8)
p.add_argument("--stress",action="store_true")
args=p.parse_args()
out=args.out.resolve();out.mkdir(parents=True,exist_ok=True)
ref=subprocess.check_output(["git","rev-parse","HEAD"],text=True).strip()
full=args.mode=="full";start=time.monotonic()
status=dict(sha=ref,mode=args.mode,stages={})
def stage(i,value):
    status["stages"][i]=value
    status["elapsed"]=time.monotonic()-start
    (out/"RUN_STATUS.json").write_text(json.dumps(status,indent=2))
    print(i,value,flush=True)
def run():
    stage(0,dict(hours=args.hours,batch=args.batch,mode=args.mode))
    torch.manual_seed(267);torch.set_num_threads(2);random.seed(267);np.random.seed(267)
    if full and not torch.cuda.is_available():raise RuntimeError("Enable GPU T4 x2 or P100 under Accelerator, or select smoke")
    if full: torch.ones(1,device="cuda").sum().item()
    import psutil
    stage(1,dict(python=sys.version,torch=torch.__version__,vision=torchvision.__version__,gpu=torch.cuda.get_device_name() if full else "CPU smoke",free=shutil.disk_usage(out).free,ram=psutil.virtual_memory().available))
    source={"name":"synthetic only"};summary={"hash":"synthetic"};metrics={"status":"not_evaluated"};cal={"status":"uncalibrated"};samples=[]
    if full:
        folder,source=acquire(out.parent/"rdd-cache",args.attached)
        source["citation"]="Arya et al., RDD2022, doi:10.6084/m9.figshare.21431547.v1. Review Figshare and image terms."
        stage(2,source)
        rows,summary=audit(folder,out)
        stage(3,summary)
    else:stage(2,"synthetic only");stage(3,"fixture tests via pytest")
    gradient=negative()
    package(model(),out/"smoke",metrics,cal,{"hash":"synthetic"},{"name":"synthetic only"})
    stage(4,dict(negative_gradient=gradient,export="passed"))
    if full:
        limit=args.hours*3600*.78-(time.monotonic()-start)
        net,history=train(rows,out,summary["hash"],limit,args.resume,batch=args.batch)
        stage(5,history)
        def pred(split):return predict(net,Images(rows,split),"cuda")
        cal=fit(pred("val"),pred("cal"));stage(6,cal)
        metrics=evaluate(pred("test"),cal)
        metrics.update(status="internal_holdout",history=history)
        test=Images(rows,"test")
        samples=[test[k][0] for k in range(min(3,len(test)))]
        if args.stress:
            other,info=acquire(out.parent/"rdd-cache",args.attached,"Czech")
            stress,details=audit(other,out/"stress","Czech")
            metrics["stress"]=evaluate(predict(net,Images(stress,"stress"),"cuda"),cal)
            metrics["stress_source"]=info
        stage(7,metrics["summary"])
        import matplotlib.pyplot as plt
        plt.bar([v["epoch"] for v in history],[v["val_ap50"] for v in history])
        plt.title("Internal validation AP50 by epoch");plt.savefig(out/"validation.png");plt.close()
    else:
        net=model()
        for i in (5,6,7):stage(i,"skipped · smoke_untrained")
    f=package(net,out,metrics,cal,summary,source,full,ref[:12]+"-"+args.mode,samples)
    stage(8,"Python ORT passed · browser not_run")
    stage(9,dict(path=str(f),bytes=f.stat().st_size,sha256=sha(f)))
    stage(10,"Download the top-level ZIP for static release or validate in the owner workspace" if full else "Preview only. Cannot activate untrained weights.")
if __name__=="__main__":
    try:run()
    except Exception as e:
        stage("failed",type(e).__name__+": "+str(e)[:300]);raise
