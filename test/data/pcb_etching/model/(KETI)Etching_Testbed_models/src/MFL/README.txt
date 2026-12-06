Inference_MFL.py는 최적화 검증용 데이터(PATH_AFTER)를 입력으로 받아,  
학습된 MFL 모델을 이용해 현재 공정의 에칭률(A1523)을 예측하고,  
목표 THMAX를 만족하도록 C/V SPEED의 최적값을 추천한 뒤, 추천값 적용 전/후 결과를 비교 파일과 레시피 파일로 저장하는 추론 스크립트이다

1. 데이터 로딩
- PATH_AFTER 불러오기
: 입력 데이터는 결측치/이상치가 없는 데이터로, 별도의 전처리는 수행하지 않고 실험에 필요한 열만을 골라 사용한다.

2. 모델 로딩
- MFL 추론에 필요한 모델 가중치와 스케일링 정보를 하나로 묶은 통합 체크포인트 파일이며, 구성 요소는 다음과 같다.

- M_state_dict
  : 현재 및 변경 후 공정 조건에서 A1523를 예측하는 Machine Model 가중치

- E_state_dict
  : Emulator 모델 가중치
  : 현재 추론 단계에서는 직접 사용되지 않지만, R_loop 학습 과정에 사용된 모델

- R_loop_ckpt["R"]
  : 목표 THMAX를 만족하는 C/V SPEED를 추천하는 Reverse Model 가중치

- R_loop_ckpt["r_mean"], R_loop_ckpt["r_scale"]
  : Reverse Model 입력 정규화에 사용되는 통계값

- x_scaler_M, x_scaler_E
  : Machine Model / Emulator 입력 스케일러

- y_scaler_M
  : Machine Model 출력값(A1523) 역변환 스케일러

3. 추론
- Machine Model(M)을 사용해 현재 PATH_AFTER 데이터의 에칭률(A1523)을 예측한다.
- Reverse Model(R)을 사용해 목표 THMAX를 만족하는 최적의 C/V SPEED를 계산한다.

4. 레시피 생성(최적 CV 도출)
 - R 모델이 추천한 C/V SPEED를 기존 PATH_AFTER 데이터에 반영한다.
 - 변경된 C/V SPEED를 다시 M 모델에 입력하여, 레시피 적용 후 예상 에칭률(A1523)을 재예측한다.

5. 출력
    inference_result.csv : PATH_AFTER 기반 MFL 적용 전/후 결과 비교 파일
  - 입력 공정 조건 (레시피)
  - THMAX_TARGET : 목표 에칭률
  - M_PRED_A1523 : 현재 입력값 기반 Machine Model의 에칭률 예측값
  - RECOMMENDED_CV: R이 추천한 CV
  - MFL_PRED_A1523 : 추천 CV 적용 후 예측값
