from pathlib import Path
import torch
from gali_cv.model import model,negative
from gali_cv.export import package
if __name__=="__main__":
    torch.manual_seed(267);torch.set_num_threads(2)
    print("Negative gradient",negative())
    print(package(model(),Path(".cache/smoke"),{"status":"not_evaluated"},{"status":"uncalibrated"},{"hash":"synthetic"},{"name":"synthetic only"}))
