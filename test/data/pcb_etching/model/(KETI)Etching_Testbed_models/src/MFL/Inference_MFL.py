from pathlib import Path
import pandas as pd
import torch
import torch.nn as nn
import numpy as np


# 1. 데이터 로딩
PATH_AFTER = Path(r"../../data/pre_complete_after_20250901.csv")
CKPT_PATH = Path(r"../../models/MFL_best.pth")
print("PATH_AFTER:", PATH_AFTER)
print("CKPT_PATH:", CKPT_PATH)

df = pd.read_csv(PATH_AFTER)


# 2. 모델 로딩
device = "cpu"

class ResidualBlock(nn.Module):
    def __init__(self, dim, dropout_rate=0.2):
        super().__init__()
        self.block = nn.Sequential(
            nn.Linear(dim, dim),
            nn.BatchNorm1d(dim),
            nn.ReLU(),
            nn.Dropout(dropout_rate),
            nn.Linear(dim, dim),
            nn.BatchNorm1d(dim)
        )
        self.relu = nn.ReLU()

    def forward(self, x):
        return self.relu(x + self.block(x))

class FinalResMLP(nn.Module):
    def __init__(self, in_dim):
        super().__init__()
        self.model = nn.Sequential(
            nn.Linear(in_dim, 256),
            nn.BatchNorm1d(256),
            nn.ReLU(),
            ResidualBlock(256),
            nn.Linear(256, 128),
            nn.BatchNorm1d(128),
            nn.ReLU(),
            nn.Linear(128, 1)
        )

    def forward(self, x):
        return self.model(x)

class EResidualBlock(nn.Module):
    def __init__(self, dim, dropout_rate=0.2):
        super().__init__()
        self.block = nn.Sequential(
            nn.Linear(dim, dim),
            nn.BatchNorm1d(dim),
            nn.ReLU(),
            nn.Dropout(dropout_rate),
            nn.Linear(dim, dim),
            nn.BatchNorm1d(dim)
        )
        self.relu = nn.ReLU()

    def forward(self, x):
        return self.relu(x + self.block(x))

class EMLP(nn.Module):
    def __init__(self, in_dim):
        super().__init__()
        self.first = nn.Sequential(nn.Linear(in_dim, 16), nn.BatchNorm1d(16), nn.ReLU())
        self.res = EResidualBlock(16)
        self.out = nn.Linear(16, 1)

    def forward(self, x):
        return self.out(self.res(self.first(x)))

class RResidualBlock(nn.Module):
    def __init__(self, dim, dropout_rate=0.1):
        super().__init__()
        self.block = nn.Sequential(
            nn.Linear(dim, dim),
            nn.BatchNorm1d(dim),
            nn.ReLU(),
            nn.Dropout(dropout_rate),
            nn.Linear(dim, dim),
            nn.BatchNorm1d(dim)
        )
        self.relu = nn.ReLU()

    def forward(self, x):
        return self.relu(x + self.block(x))

class RMLP(nn.Module):
    def __init__(self, in_dim, hidden=64):
        super().__init__()
        self.first = nn.Sequential(
            nn.Linear(in_dim, hidden),
            nn.BatchNorm1d(hidden),
            nn.ReLU()
        )
        self.res = RResidualBlock(hidden, dropout_rate=0.1)
        self.out = nn.Linear(hidden, 1)
        nn.init.constant_(self.out.bias, 1.3)

    def forward(self, x):
        return self.out(self.res(self.first(x)))

ckpt = torch.load(CKPT_PATH, map_location="cpu", weights_only=False)

M = FinalResMLP(in_dim=5)
E = EMLP(in_dim=5)
R_loop = RMLP(in_dim=5)

M.load_state_dict(ckpt["M_state_dict"])
E.load_state_dict(ckpt["E_state_dict"])
R_loop.load_state_dict(ckpt["R_loop_state_dict"])

x_scaler_M_mean = np.array(ckpt["x_scaler_M_mean"], dtype=np.float32)
x_scaler_M_scale = np.array(ckpt["x_scaler_M_scale"], dtype=np.float32)

x_scaler_E_mean = np.array(ckpt["x_scaler_E_mean"], dtype=np.float32)
x_scaler_E_scale = np.array(ckpt["x_scaler_E_scale"], dtype=np.float32)

y_scaler_M_mean = np.array(ckpt["y_scaler_M_mean"], dtype=np.float32)
y_scaler_M_scale = np.array(ckpt["y_scaler_M_scale"], dtype=np.float32)

r_mean = np.array(ckpt["r_mean"], dtype=np.float32)
r_scale = np.array(ckpt["r_scale"], dtype=np.float32)

M.eval()
E.eval()
R_loop.eval()

print("MFL_best.pth 로드 완료")


# 3. 추론
X_COLS = ["H2O2", "H2SO4_2", "CU", "C/V SPEED", "TEMPERATE"]
X_COLS_R = ["H2O2", "H2SO4_2", "CU", "TEMPERATE", "THMAX"]

def predict_M(df_in):
    X = df_in[X_COLS].to_numpy(np.float32)
    Xs = (X - x_scaler_M_mean) / x_scaler_M_scale
    with torch.no_grad():
        y_s = M(torch.from_numpy(Xs).to(device)).cpu().numpy()
    return (y_s * y_scaler_M_scale + y_scaler_M_mean).reshape(-1)

def predict_E(df_in):
    X = df_in[X_COLS].to_numpy(np.float32)
    Xs = (X - x_scaler_E_mean) / x_scaler_E_scale
    with torch.no_grad():
        y_s = E(torch.from_numpy(Xs).to(device)).cpu().numpy()
    return (y_s * y_scaler_M_scale + y_scaler_M_mean).reshape(-1)

def predict_R(df_in):
    X = df_in[X_COLS_R].to_numpy(np.float32)
    Xs = ((X - r_mean) / r_scale).astype(np.float32)
    with torch.no_grad():
        cv = R_loop(torch.from_numpy(Xs).to(device)).cpu().numpy().reshape(-1)
    return cv


# 4. 레시피 생성
def make_recipe(df_input, target_thmax=1.2):

    df_work = df_input.copy()
    df_work["THMAX"] = target_thmax

    current_pred = predict_M(df_work)
    recommended_cv = predict_R(df_work)

    df_recipe = df_work.copy()
    df_recipe["C/V SPEED"] = recommended_cv

    pred_after = predict_M(df_recipe)

    out = df_input.copy()
    out["THMAX_TARGET"] = target_thmax
    out["M_PRED_A1523"] = current_pred
    out["RECOMMENDED_CV"] = recommended_cv
    out["MFL_PRED_A1523"] = pred_after

    return out


# 5. 출력
def main():
    result_df = make_recipe(df)
    result_df = result_df.dropna(axis=1, how="all")
    result_df.to_csv("../../results/MFL/inference_result.csv", index=False, encoding="utf-8-sig")

    print("Saved: inference_result.csv")


if __name__ == "__main__":
    main()



