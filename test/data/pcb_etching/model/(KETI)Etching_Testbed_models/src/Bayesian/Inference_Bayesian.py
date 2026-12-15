# -*- coding: utf-8 -*-
"""
부스팅(CatBoost) 서러게이트 + BoTorch 기반 베이지안 최적화(BO)로
목표 식각률(A1523)에 근접하도록 공정 제어변수(C/V SPEED)를 추천하는 프로그램.

1) 학습된 CatBoost 서러게이트 모델 Import
 -> 학습 모델이 없으면 boosting_engine.py의 main()을 통해 학습 후 저장된 모델(.cbm)을 BO에서 로드해서 사용 가능
 -> 또한, 최적 C/V SPEED의 Bound 설정을 위해 Catboost 학습에 사용한 CSV 파일이 필요 
2) 테스트 조건(최적화 대상) 로드/전처리 (test_csv)
3) BO로 각 테스트 조건(row)별 최적 C/V SPEED 탐색
4) 결과 CSV 저장 + (선택) 수렴(Convergence) 트레이스 시각화
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from typing import Dict, List, Tuple

import numpy as np
import pandas as pd

from catboost import CatBoostRegressor

import torch
from botorch.models import SingleTaskGP
from botorch.fit import fit_gpytorch_mll
from botorch.acquisition import LogExpectedImprovement
from botorch.optim import optimize_acqf
from gpytorch.mlls import ExactMarginalLogLikelihood
from botorch.models.transforms.outcome import Standardize

# =============================================================================
# Config
# =============================================================================

@dataclass
class BOConfig:
    # Paths
    test_csv: str

    # Columns
    x_cols: Tuple[str, ...] = ("CU", "H2SO4_2", "H2O2", "C/V SPEED", "TEMPERATE") # BO에서 제어할 변수 포함한 입력 컬럼들
    y_col: str = "A1523" # BO에서 예측할 목표 변수

    # BO 
    target_value: float = 1.2 # 목표 식각률
    n_initial: int = 5 # 초기 랜덤 샘플 수
    n_iterations: int = 50 # 베이지안 최적화 반복 횟수
    control_vars: Tuple[str, ...] = ("C/V SPEED",) # 최적화할 제어변수
    control_bounds: Dict[str, Tuple[float, float]] | None = None # 최적화할 제어변수의 범위

    # Execution
    run_mode: str = "subset"  # "subset" or "all" 로 실행 모드 선택
    selected_indices: Tuple[int, ...] = (0) # subset 모드에서 최적화할 test_X_clean의 Original_Index (콤마구분)
    random_state: int = 42 # 재현성 위한 시드

    # Output
    out_csv: str = "../../results/Bayesian/optimization_results_test_conditions.csv" # 최적화 결과 저장 경로

    # Visualization
    plot_trace: bool = True # 수렴 트레이스 시각화 여부
    plot_index: int = 0  # Original_Index (row index in test_X_clean)

    # CatBoost 모델 로드
    cat_model_path: str | None = "../../models/CatBoost_best.cbm" # CatBoost 모델 파일 경로 지정


# =============================================================================
# 1) Test conditions load / preprocessing
# =============================================================================

def to_numeric_df(df: pd.DataFrame, cols: List[str]) -> pd.DataFrame:
    """지정 컬럼을 숫자로 변환. 변환 불가 값은 NaN 처리."""
    out = df.copy()
    for c in cols:
        out[c] = pd.to_numeric(out[c], errors="coerce")
    return out

def load_test_conditions(cfg: BOConfig) -> Tuple[pd.DataFrame, pd.DataFrame]:
    """최적화 대상 데이터 로드 후, x_cols만 뽑아 clean 버전 생성."""
    df_test = pd.read_csv(cfg.test_csv, encoding="utf-8-sig", low_memory=False)

    missing = [c for c in cfg.x_cols if c not in df_test.columns]
    if missing:
        raise ValueError(f"Missing required columns in test_csv: {missing}")

    test_X = df_test[list(cfg.x_cols)].copy()
    test_X = to_numeric_df(test_X, list(cfg.x_cols))

    # 결측 제거 (원본 인덱스 유지)
    test_X_clean = test_X.dropna().copy()

    return df_test, test_X_clean

# =============================================================================
# 2) BO (Bayesian Optimization)
# =============================================================================

def build_bounds_from_config(cfg: BOConfig) -> Tuple[List[str], List[int], torch.Tensor]:
    """
    최적화할 제어변수(control_vars)의 탐색 범위(bounds)를 설정값 기준으로 산출.
    - cfg.control_bounds 예:
      {"C/V SPEED": (1.0, 6.0)}
    """
    control_vars = list(cfg.control_vars)
    x_cols = list(cfg.x_cols)

    missing = [v for v in control_vars if v not in x_cols]
    if missing:
        raise ValueError(f"control_vars not found in x_cols: {missing}")

    if not cfg.control_bounds:
        raise ValueError("control_bounds must be provided. Example: {'C/V SPEED': (min, max)}")

    missing_bounds = [v for v in control_vars if v not in cfg.control_bounds]
    if missing_bounds:
        raise ValueError(f"Missing bounds for control_vars: {missing_bounds}")

    control_indices = [x_cols.index(v) for v in control_vars]

    bounds_dict: Dict[str, Dict[str, float]] = {}
    eps = 1e-6

    for v in control_vars:
        vmin, vmax = cfg.control_bounds[v]
        vmin = float(vmin)
        vmax = float(vmax)

        if vmin > vmax:
            raise ValueError(f"Invalid bounds for {v}: min > max ({vmin} > {vmax})")

        if np.isclose(vmin, vmax):
            vmin -= eps
            vmax += eps

        bounds_dict[v] = {"min": vmin, "max": vmax}

    lower = torch.tensor([bounds_dict[v]["min"] for v in control_vars], dtype=torch.double)
    upper = torch.tensor([bounds_dict[v]["max"] for v in control_vars], dtype=torch.double)
    bounds = torch.stack([lower, upper], dim=0)

    print("\nControl vars & bounds:")
    for v in control_vars:
        print(f"  - {v}: [{bounds_dict[v]['min']:.6f}, {bounds_dict[v]['max']:.6f}]")

    return control_vars, control_indices, bounds

### Normalization / Denormalization (SingletaskGP는 [0,1] 범위에서 학습하는 것이 일반적이므로, BO 과정에서 제어변수는 [0,1]로 정규화/역정규화해서 사용) ###

def normalize(X: torch.Tensor, bounds: torch.Tensor) -> torch.Tensor:
    """Bound 원래 스케일 -> [0,1] 정규화"""
    return (X - bounds[0]) / (bounds[1] - bounds[0])


def denormalize(X_norm: torch.Tensor, bounds: torch.Tensor) -> torch.Tensor:
    """Bound [0,1] 정규화 -> 원래 스케일"""
    return bounds[0] + X_norm * (bounds[1] - bounds[0])


def make_objective_function(
    X_fixed: np.ndarray,
    surrogate_model: CatBoostRegressor,
    control_indices: List[int],
    target_value: float,
    device: torch.device,
    dtype: torch.dtype,
):
    """
    테스트 조건 1개(X_fixed)를 고정해두고, 제어변수(control_vars)만 바꿨을 때의 점수(score)를 계산하는 함수를 반환.
    score = -abs(pred - target)  (target에 가까울수록 score가 큼)
    """
    X_fixed = X_fixed.astype(np.float64).copy()

    def objective_torch(X_control: torch.Tensor) -> torch.Tensor:
        Xc = X_control.detach().cpu().numpy()
        if Xc.ndim == 1:
            Xc = Xc.reshape(1, -1)

        n = Xc.shape[0]
        X_full = np.tile(X_fixed, (n, 1))  # (n, p)

        for i, col_idx in enumerate(control_indices):
            X_full[:, col_idx] = Xc[:, i]

        preds = surrogate_model.predict(X_full).astype(np.float64)  # (n,)
        score = -np.abs(preds - target_value)  # (n,)

        return torch.from_numpy(score).to(device=device, dtype=dtype).unsqueeze(-1)  # (n,1)

    return objective_torch


def run_bo_for_one_condition(
    X_fixed: np.ndarray,
    surrogate_model: CatBoostRegressor,
    bounds: torch.Tensor,
    control_indices: List[int],
    target_value: float,
    n_initial: int,
    n_iterations: int,
    seed: int,
):
    """
    테스트 조건 1개에 대해 BO 수행:
      1) 초기 샘플 n_initial개 생성
      2) GP 학습
      3) LogEI로 다음 후보 선택
      4) n_iterations 반복
      5) 최적 제어변수와 예측 결과 반환
    """
    device = torch.device("cpu")
    dtype = torch.double

    bounds = bounds.to(device=device, dtype=dtype)
    d = bounds.shape[1]

    unit_bounds = torch.stack(
        [
            torch.zeros(d, device=device, dtype=dtype),
            torch.ones(d, device=device, dtype=dtype),
        ],
        dim=0,
    )

    # (A) 초기 예측
    initial_pred = float(surrogate_model.predict(X_fixed.reshape(1, -1))[0])

    # (B) 목적함수 준비
    objective_torch = make_objective_function(
        X_fixed=X_fixed,
        surrogate_model=surrogate_model,
        control_indices=control_indices,
        target_value=target_value,
        device=device,
        dtype=dtype,
    )

    # (C) 초기 샘플 생성
    torch.manual_seed(seed)
    rand01 = torch.rand(n_initial, d, device=device, dtype=dtype)
    initial_X = denormalize(rand01, bounds)
    initial_Y = objective_torch(initial_X)

    # (D) GP는 정규화([0,1]) 공간에서 학습
    train_X = normalize(initial_X, bounds)
    train_Y = initial_Y.clone()

    # (E) 수렴 트레이스
    best_trace: List[float] = [(-train_Y.max()).item()]

    for _ in range(n_iterations):
        gp_model = SingleTaskGP(
            train_X, train_Y, outcome_transform=Standardize(m=1)
        ).to(device=device, dtype=dtype)

        mll = ExactMarginalLogLikelihood(gp_model.likelihood, gp_model)
        fit_gpytorch_mll(mll)

        best_f = train_Y.max().item()
        acqf = LogExpectedImprovement(gp_model, best_f=best_f)

        candidate_norm, _ = optimize_acqf(
            acqf,
            bounds=unit_bounds,
            q=1,
            num_restarts=10,
            raw_samples=256,
        )

        candidate = denormalize(candidate_norm, bounds)
        new_Y = objective_torch(candidate)

        train_X = torch.cat([train_X, candidate_norm], dim=0)
        train_Y = torch.cat([train_Y, new_Y], dim=0)

        best_trace.append((-train_Y.max()).item())

    # (F) 최적값 추출
    best_idx = train_Y.squeeze(-1).argmax().item()
    best_X_norm = train_X[best_idx]
    best_X_denorm = denormalize(best_X_norm, bounds)

    # (G) 최종 예측
    X_optimal = X_fixed.astype(np.float64).copy()
    for i, col_idx in enumerate(control_indices):
        X_optimal[col_idx] = float(best_X_denorm[i].item())

    final_pred = float(surrogate_model.predict(X_optimal.reshape(1, -1))[0])

    return {
        "initial_pred": initial_pred,
        "final_pred": final_pred,
        "best_X_denorm": best_X_denorm.detach().cpu(),
        "X_optimal": X_optimal,
        "best_abs_error_trace": best_trace,
    }


def run_batch_optimization(
    test_X_clean: pd.DataFrame,
    surrogate_model: CatBoostRegressor,
    bounds: torch.Tensor,
    control_vars: List[str],
    control_indices: List[int],
    cfg: BOConfig,
) -> List[Dict]:
    """test_X_clean의 각 row(또는 subset)에 대해 BO를 수행하고 결과(dict) 리스트 반환."""
    if cfg.run_mode == "all":
        subset = test_X_clean
    else:
        selected = list(cfg.selected_indices)
        valid_idx = [i for i in selected if i in test_X_clean.index]
        missing = sorted(set(selected) - set(valid_idx))
        if missing:
            print("test_X_clean에 없는 인덱스(결측 제거 등으로 제외됨):", missing)
        subset = test_X_clean.loc[valid_idx]

    print("\n" + "=" * 80)
    print(f"테스트 조건별 최적화 시작 | target={cfg.target_value} | mode={cfg.run_mode} | rows={len(subset)}")
    print("=" * 80)

    optimization_results: List[Dict] = []

    for idx, (row_idx, test_row) in enumerate(subset.iterrows()):
        print(f"\n[{idx+1}/{len(subset)}] 조건 {row_idx} 최적화 중...")

        X_fixed = test_row.values.copy()

        out = run_bo_for_one_condition(
            X_fixed=X_fixed,
            surrogate_model=surrogate_model,
            bounds=bounds,
            control_indices=control_indices,
            target_value=cfg.target_value,
            n_initial=cfg.n_initial,
            n_iterations=cfg.n_iterations,
            seed=cfg.random_state + idx,
        )

        initial_prediction = float(out["initial_pred"])
        final_prediction = float(out["final_pred"])

        initial_error = abs(initial_prediction - cfg.target_value)
        final_error = abs(final_prediction - cfg.target_value)
        improvement = initial_error - final_error

        best_X_denorm = out["best_X_denorm"]

        print(f"  초기 예측 A1523: {initial_prediction:.6f}")
        print(f"  최적화 후 A1523: {final_prediction:.6f}")
        print(f"  개선량: {improvement:.6f} (오차 감소)")

        for i, var in enumerate(control_vars):
            print(f"  {var} 기존값: {float(X_fixed[control_indices[i]]):.6f}")
            print(f"  {var} 추천값: {float(best_X_denorm[i].item()):.6f}")

        result_dict: Dict = {
            "Original_Index": int(row_idx),
            "Initial_Prediction": initial_prediction,
            "Final_Prediction": final_prediction,
            "Target": cfg.target_value,
            "Initial_Error": initial_error,
            "Final_Error": final_error,
            "Improvement": improvement,
        }

        for i, var in enumerate(control_vars):
            result_dict[f"{var}_Original"] = float(X_fixed[control_indices[i]])
            result_dict[f"{var}_Optimal"] = float(best_X_denorm[i].item())

        result_dict["Convergence_BestAbsError_Trace"] = out["best_abs_error_trace"]
        optimization_results.append(result_dict)

    return optimization_results


# =============================================================================
# 3) Output / Visualization
# =============================================================================

def save_and_summarize(results: List[Dict], cfg: BOConfig) -> pd.DataFrame:
    results_df = pd.DataFrame(results).copy()
    results_df.to_csv(cfg.out_csv, index=False)

    print("\n" + "=" * 80)
    print("최적화 완료")
    print("=" * 80)
    print(f"\n평균 개선량: {results_df['Improvement'].mean():.6f}")
    print(f"최대 개선량: {results_df['Improvement'].max():.6f}")
    print(f"개선된 샘플 수: {(results_df['Improvement'] > 0).sum()}/{len(results_df)}")
    print(f"\n결과 저장: {cfg.out_csv}")

    top_improvements = results_df.nlargest(10, "Improvement").reset_index(drop=True)
    top_improvements.insert(0, "Rank", range(1, len(top_improvements) + 1))

    print("\n상위 10개 개선 사례:")
    cols = [
        "Rank",
        "Original_Index",
        "C/V SPEED_Original",
        "Initial_Prediction",
        "C/V SPEED_Optimal",
        "Final_Prediction",
        "Initial_Error",
        "Final_Error",
        "Improvement",
    ]
    print(top_improvements[cols])

    return results_df


def plot_convergence_trace_for_one(
    optimization_results: List[Dict],
    cfg: BOConfig,
) -> None:
    import matplotlib.pyplot as plt

    viz_row_idx = cfg.plot_index

    row_result = None
    for r in optimization_results:
        if int(r["Original_Index"]) == int(viz_row_idx):
            row_result = r
            break

    if row_result is None:
        print(f"[plot_trace] Original_Index={viz_row_idx} not found in optimization_results. skip.")
        return

    trace = row_result.get("Convergence_BestAbsError_Trace", None)
    if trace is None:
        print(f"[plot_trace] trace not found for Original_Index={viz_row_idx}. skip.")
        return

    if not isinstance(trace, (list, tuple)) or len(trace) == 0:
        print(f"[plot_trace] invalid trace for Original_Index={viz_row_idx}: {trace}")
        return

    trace = [float(x) for x in trace]

    plt.figure(figsize=(8, 4))
    plt.plot(range(len(trace)), trace, marker="o")
    plt.xlabel("Iteration")
    plt.ylabel("|pred - target| (best so far)")
    plt.title(f"Convergence Trace (Original_Index={viz_row_idx})")
    plt.grid(True, alpha=0.3)

    out_png = f"convergence_trace_{viz_row_idx}.png"
    plt.tight_layout()
    plt.savefig(out_png, dpi=200, bbox_inches="tight")
    plt.close()

    print(f"[plot_trace] saved: {out_png}")


# =============================================================================
# Main (BO only)
# =============================================================================

def parse_args() -> BOConfig:
    p = argparse.ArgumentParser(description="CatBoost surrogate + BoTorch Bayesian Optimization for C/V SPEED")

    # boosting model load
    p.add_argument("--cat_model_path", type=str, default=None, help="CatBoost 모델 파일(.cbm)")

    # bo / optimization
    p.add_argument("--test_csv", type=str, required=True, help="최적화 대상 CSV 경로 (after)")
    p.add_argument("--out_csv", type=str, default="optimization_results_test_conditions.csv", help="결과 CSV 저장 경로")
    p.add_argument("--target", type=float, default=1.2, help="목표 식각률(A1523)")
    p.add_argument("--n_initial", type=int, default=10, help="조건당 초기 샘플 수")
    p.add_argument("--n_iter", type=int, default=50, help="조건당 BO iteration 수")
    p.add_argument("--run_mode", type=str, default="subset", choices=["subset", "all"], help="subset/all 실행")
    p.add_argument("--selected_indices", type=str, default="0,5,7,10,40,123", help="subset 모드 인덱스(콤마구분)")
    p.add_argument("--plot_trace", action="store_true", help="수렴 트레이스(1개 인덱스) 시각화")
    p.add_argument("--plot_index", type=int, default=40, help="plot_trace 대상 Original_Index")

     # bounds 지정
    p.add_argument("--cv_speed_min", type=float, required=True, help="C/V SPEED 최소값")
    p.add_argument("--cv_speed_max", type=float, required=True, help="C/V SPEED 최대값")
    p.add_argument("--random_state", type=int, default=42, help="랜덤 시드")

    args = p.parse_args()

    selected = tuple(int(x.strip()) for x in args.selected_indices.split(",") if x.strip())

    bo_cfg = BOConfig(
        test_csv=args.test_csv,
        out_csv=args.out_csv,
        target_value=args.target,
        n_initial=args.n_initial,
        n_iterations=args.n_iter,
        run_mode=args.run_mode,
        selected_indices=selected,
        plot_trace=args.plot_trace,
        plot_index=args.plot_index,
        cat_model_path=(args.cat_model_path if args.cat_model_path else BOConfig.cat_model_path),
        control_bounds={
            "C/V SPEED": (args.cv_speed_min, args.cv_speed_max),
        },
        random_state=args.random_state,
    )
    return bo_cfg


def main() -> None:
    cfg = parse_args()

    # 1) Load surrogate model
    surrogate_model = CatBoostRegressor()
    surrogate_model.load_model(cfg.cat_model_path)
    print(f"\n✓ CatBoost model loaded: {cfg.cat_model_path}")

    # 2) Load test conditions
    _, test_X_clean = load_test_conditions(cfg)
    print(f"\n전처리 후 테스트 조건: {test_X_clean.shape[0]}개")

    # 3) Bounds (설정값 기준)
    control_vars, control_indices, bounds = build_bounds_from_config(cfg)

    # 4) BO 실행
    optimization_results = run_batch_optimization(
        test_X_clean=test_X_clean,
        surrogate_model=surrogate_model,
        bounds=bounds,
        control_vars=control_vars,
        control_indices=control_indices,
        cfg=cfg,
    )

    # 5) 저장/요약
    _ = save_and_summarize(optimization_results, cfg)

    # 6) (선택) 수렴 트레이스
    if cfg.plot_trace:
        plot_convergence_trace_for_one(
            optimization_results=optimization_results,
            cfg=cfg,
        )

if __name__ == "__main__":
    main()