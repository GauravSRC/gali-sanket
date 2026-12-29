import torch, torchvision, types
from torch import nn
from torchvision.models.detection import ssdlite320_mobilenet_v3_large as ssdlite

def model(pretrained=False):
    # Copy matching parameters from the original 91-class builder into the native 5-class builder.
    net=ssdlite(weights=None,weights_backbone=None,num_classes=5)
    if pretrained:
        old=ssdlite(weights="DEFAULT").state_dict()
        net.load_state_dict({k:v for k,v in old.items() if net.state_dict()[k].shape==v.shape},strict=False)
    assert list(net.transform.image_mean)==list(net.transform.image_std)==[.5]*3
    assert tuple(net.transform.fixed_size)==(320,320)
    count=net.anchor_generator.num_anchors_per_location()
    for n,block in zip(count,net.head.classification_head.module_list):
        conv=[c for c in block.modules() if isinstance(c,nn.Conv2d)]
        assert conv[-1].out_channels==5*n and conv[0].in_channels>0
    native=type(net).compute_loss
    def loss(self,targets,outputs,anchors,match):
        losses=native(self,targets,outputs,anchors,match)
        empty=[i for i,t in enumerate(targets) if not len(t["boxes"])]
        if empty:
            z=outputs["cls_logits"][empty].float()
            hard=(-z.log_softmax(-1)[:,:,0]).topk(64,dim=1).values.mean()
            losses["classification"]=losses["classification"]+.25*hard
        return losses
    net.compute_loss=types.MethodType(loss,net)
    return net

def train_mode(net):
    net.train()
    for m in net.modules():
        if isinstance(m,nn.BatchNorm2d):m.eval()
    return net

class Heads(nn.Module):
    def __init__(self,net):
        super().__init__();self.backbone=net.backbone;self.head=net.head
    def forward(self,image):
        out=self.head(list(self.backbone(image).values()))
        return out["bbox_regression"],out["cls_logits"]

def negative():
    net=train_mode(model())
    losses=net([torch.rand(3,320,320)],[dict(boxes=torch.empty(0,4),labels=torch.empty(0,dtype=torch.long))])
    assert losses["bbox_regression"].item()==0
    losses["classification"].backward()
    total=sum(p.grad.abs().sum() for p in net.head.classification_head.parameters() if p.grad is not None)
    assert torch.isfinite(total) and total>0
    return float(total)
