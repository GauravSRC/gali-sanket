import nbformat
def test_notebook():
    n=nbformat.read("notebooks/GaliSanket_Kaggle.ipynb",as_version=4)
    nbformat.validate(n)
    for c in n.cells:
        if c.cell_type=="code":compile(c.source,"cell","exec")
