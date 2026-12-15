// 등록 결과 맨 아래 「추론」 링크의 갈래. React 없음. 엔진 판정(readiness.state)이 ready 일 때만 주 단추 「추론해 보기」,
// 그 밖(검사 중 · 확인 필요 · 실패 · 판정 없음)은 같은 곳으로 가는 옅은 「추론 화면 보기」 와 까닭 한 줄.
export type InferLinkView = { ready: boolean; label: string; hint: string | null }

export const INFER_HINT = "추론 준비가 끝나면 추론할 수 있습니다."

export function inferLinkView(state: string | null | undefined): InferLinkView {
  return state === "ready" ? { ready: true, label: "추론해 보기", hint: null } : { ready: false, label: "추론 화면 보기", hint: INFER_HINT }
}
