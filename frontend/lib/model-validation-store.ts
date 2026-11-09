// 형만 남긴다. 브라우저 기록(localStorage)으로 「검증 중」을 지어내던 읽기 · 쓰기 함수는 지웠다.
// lib/inference/readiness-label.ts 가 이 형을 import 하므로 형 자리만 둔다.
export type ModelValidationStatus = "validating" | "valid" | "invalid"
