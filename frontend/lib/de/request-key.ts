// 엔진에 보내는 Idempotency-Key. 누를 때마다 하나 만든다(엔진 규칙: 1 ~ 200자).
// crypto.randomUUID 는 보안 문맥(https · localhost)에만 있다 — 서버 주소를 http 로 연 화면에서는 대신 키를 쓴다.
export const newRequestKey = (): string =>
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `k-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
