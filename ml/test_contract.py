from pathlib import Path
import torch
from gali_cv.data import parse,audit,Images
from gali_cv.model import negative
from PIL import Image
import numpy as np
def test_parse(tmp_path):
    f=tmp_path/'x.xml'
    for text,state in [(None,'missing'),('<','malformed'),('<annotation/>','empty')]:
        if text:f.write_text(text)
        assert parse(f,20,20)[0]==state
    xml='<annotation><object><name>D40</name><bndbox><xmin>1</xmin><ymin>1</ymin><xmax>20</xmax><ymax>20</ymax></bndbox></object></annotation>'
    f.write_text(xml);assert parse(f,20,20)[1]==[[0,0,20,20,4]]
    f.write_text(xml.replace("D40","other"));assert parse(f,20,20)[0]=="unsupported"
def test_groups(tmp_path):
    d=tmp_path/"train";d.mkdir()
    for i in range(31):
        Image.fromarray(np.random.default_rng(i%30).integers(0,255,(30,30,3),dtype=np.uint8)).save(d/f"{i}.jpg")
        (d/f"{i}.xml").write_text("<annotation/>")
    rows,summary=audit(tmp_path,tmp_path/"out")
    assert len(summary["splits"])==4 and summary["groups"]==30
    assert all(len({x["split"] for x in rows if x["group"]==r["group"]})==1 for r in rows)
    assert Images(rows,"train")[0][1]["boxes"].shape==(0,4)
def test_empty():
    torch.set_num_threads(2)
    assert negative()>0

def test_detection_order_and_rare_class():
    from gali_cv.metrics import match, fit, evaluate
    row=dict(group=1,truth=np.array([1]),pred=np.array([1,1]),raw=np.zeros(5),
             score=np.array([.1,.8]),ious=np.array([[.9],[.9]]))
    assert match([row],1)==(1,[(.8,1,1),(.1,0,1)])
    config=fit([row],[row])
    assert config["classes"]["D00"]["threshold"]==.8
    assert config["classes"]["D10"]["weights"] is None
    assert evaluate([row],config)["classes"]["D00"]["AP50"]==1

def test_threshold_includes_ties():
    from gali_cv.metrics import fit
    row=dict(group=1,truth=np.array([1,1]),pred=np.ones(5),raw=np.zeros(5),
             score=np.array([.9,.8,.8,.8,.8]),ious=np.array([[1,0],[0,1],[0,0],[0,0],[0,0]]))
    assert fit([row],[])["classes"]["D00"]["threshold"]==.9

def test_ambiguous_annotations(tmp_path):
    import pytest
    for part in ("a","b"):
        d=tmp_path/"train"/part
        d.mkdir(parents=True)
        (d/"same.xml").write_text("<annotation/>")
    with pytest.raises(ValueError,match="Ambiguous"):audit(tmp_path,tmp_path/"out")
