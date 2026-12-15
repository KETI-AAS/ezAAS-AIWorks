Bayesian Optimizer 사용 가이드

이 프로그램은 학습된 CatBoost surrogate model을 이용해, 입력된 테스트 조건에 대해 목표 식각률(A1523)에 가까워지도록 C/V SPEED 값을 베이지안 최적화로 추천합니다. 테스트 데이터는 test_csv에서 읽고, C/V SPEED 탐색 범위는 사용자가 직접 입력한 최소값/최대값을 사용합니다.

#추론 코드 실행 방법
python Inference_Bayesian.py \
  --test_csv  "/data/pre_complete_after_20250901.csv" \
  --out_csv   "/results/Bayesian/optimization_results_test_conditions.csv" \
  --cv_speed_min 0.8 \
  --cv_speed_max 2.0 \
  --target 1.2 \
  --n_initial 5 \
  --n_iter 50 \
  --run_mode subset \
  --selected_indices "0,5,7" \
  --plot_trace \
  --plot_index 40 \
  --cat_model_path "/models/CatBoost_best.cbm" \

#필수 입력값
1. --test_csv: 최적화 대상 CSV 파일 경로
2. --cv_speed_min: C/V SPEED 탐색 최소값
3. --cv_speed_max: C/V SPEED 탐색 최대값

#선택 입력값
1. --cat_model_path: CatBoost .cbm 모델 파일 경로
입력하지 않으면 코드에 설정된 기본 경로를 사용합니다.
2. --out_csv: 결과 저장 CSV 파일명 또는 경로
기본값: optimization_results_test_conditions.csv
3. --target: 목표 식각률 (A1523)
기본값: 1.2
4. --n_initial: 초기 랜덤 샘플 수
기본값: 5
5. --n_iter: 베이지안 최적화 반복 횟수
기본값: 50
6. --run_mode: 실행 모드 subset: 일부 행만 실행/all: 전체 행 실행
기본값: subset, (subset 모드에서는 selected_indices만 실행됨)
## run_mode=subset일 경우 지정한 인덱스만 최적화하고, 존재하지 않는 인덱스는 제외 메시지가 출력됩니다.
7. --selected_indices: subset 모드에서 최적화할 원본 인덱스 목록
예: "0,40"
기본값: "0,5,7,10,40,123"

8. --plot_trace: 수렴 트레이스 이미지 저장 여부, 옵션을 넣으면 저장됨
9. --plot_index: plot_trace 대상 인덱스
기본값: 40
10. --random_state: 랜덤 시드
기본값: 42

# 기본 실행 예시
python bayesian_optimizer.py \
  --test_csv "/path/to/pre_complete_after_20250901.csv" \
  --cv_speed_min 1.0 \
  --cv_speed_max 5.0

# 모델 경로를 직접 지정하는 예시
python bayesian_optimizer.py \
  --cat_model_path "/path/to/CatBoost_best.cbm" \
  --test_csv "/path/to/pre_complete_after_20250901.csv" \
  --cv_speed_min 1.0 \
  --cv_speed_max 5.0

# 전체 데이터(all) 실행 예시
python bayesian_optimizer.py \
  --test_csv "/path/to/pre_complete_after_20250901.csv" \
  --cv_speed_min 1.0 \
  --cv_speed_max 5.0 \
  --run_mode all

# 일부 인덱스(subset)만 실행 예시
python bayesian_optimizer.py \
  --test_csv "/path/to/pre_complete_after_20250901.csv" \
  --cv_speed_min 1.0 \
  --cv_speed_max 5.0 \
  --run_mode subset \
  --selected_indices "0,5,7,10,40,123"

# 목표값과 반복 수를 바꾸는 예시
python bayesian_optimizer.py \
  --test_csv "/path/to/pre_complete_after_20250901.csv" \
  --cv_speed_min 1.0 \
  --cv_speed_max 5.0 \
  --target 1.25 \
  --n_initial 15 \
  --n_iter 80 \
  --random_state 123

# 수렴 트레이스 저장 예시
python bayesian_optimizer.py \
  --test_csv "/path/to/pre_complete_after_20250901.csv" \
  --cv_speed_min 0.8 \
  --cv_speed_max 1.5 \
  --plot_trace \
  --plot_index 40

## 실행 시 convergence_trace_40.png 같은 파일이 저장됩니다. 업로드된 스냅샷 기준으로도 plot_trace가 켜지면 해당 인덱스 기준으로 PNG를 저장

