// 등록에서 바탕 모델을 한 번 묻는 칸의 값(카드 0259). React 없음.
// 칸의 글 하나가 값이다: 빈 글(안 적음) · 이름 · NO_BASE_MODEL_ANSWER(「없음 — 처음부터 학습」). 서비스 base_model.py 와 글자까지 같다.
export const NO_BASE_MODEL_ANSWER = "__none__"
export const BASE_MODEL_MAX_CHARS = 200
export const FROM_SCRATCH_CHOICE = "없음 — 처음부터 학습"

/** 확인 줄 · 답한 줄에 보이는 글. 안 적었으면 빈 글. */
export const baseModelWords = (value: string | undefined): string => (value === NO_BASE_MODEL_ANSWER ? FROM_SCRATCH_CHOICE : (value ?? "").trim())
