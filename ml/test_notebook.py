import nbformat
def test_notebook():
    n=nbformat.read("notebooks/GaliSanket_Kaggle.ipynb",as_version=4)
    nbformat.validate(n)
    for c in n.cells:
        if c.cell_type=="code":compile(c.source,"cell","exec")

def test_wheel_preflight():
    from pathlib import Path
    n=nbformat.read("notebooks/GaliSanket_Kaggle.ipynb",as_version=4)
    setup=[c.source for c in n.cells if c.cell_type=="code"][1]
    assert "--only-binary=:all:" in setup and "torchvision.ops.nms" in setup
    assert "ensurepip" not in setup and "torch==" not in setup
    assert set(Path("ml/requirements.txt").read_text().splitlines())=={"onnx==1.18.0","onnxruntime==1.20.1"}
