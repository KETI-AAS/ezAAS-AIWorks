// 등록 요청이 나가 있는 동안의 떠나기 경고(새로고침 · 탭 닫기). React 없음. 글은 브라우저가 정한다.
type Target = Pick<Window, "addEventListener" | "removeEventListener">

const warn = (event: BeforeUnloadEvent) => {
  event.preventDefault()
  event.returnValue = ""
}

/** `sending` 인 동안만 건다. 돌려준 함수를 부르면 푼다. */
export function leaveWarning(target: Target, sending: boolean): () => void {
  if (!sending) return () => {}
  target.addEventListener("beforeunload", warn)
  return () => target.removeEventListener("beforeunload", warn)
}
