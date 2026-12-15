# deploy-engine

DeployEngine(별도 저장소 `KETI-AAS/DeployEngine`)을 쓰는 화면 부품.

| 폴더 | 화면 |
|---|---|
| `training/` | AI 학습 화면 틀과 1 · 6 · 7단계(모델 고르기 · 학습 실행 · 결과), 학습 작업 상세 |
| `inference/` | 추론 작업대(입력 칸 · 결과 보기 · 실행 기록) |
| `jobs/` | 위쪽 알림 · 진행 중 작업 추적 |

여러 서비스를 함께 쓰는 화면(홈 · 관리 · AAS 카탈로그)과 공통 부품(ui · layout · auth · works)은 `components/` 바로 아래에 둔다.
