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
