// 서버 컴포넌트가 넘긴 약속은 클라이언트에서 React thenable 로 온다. 그 then() 은 새 약속을 돌려주지 않아
// `.then(...).catch(...)` 가 undefined.catch 로 터진다(검수 73 · 추론 화면 전체가 오류 경계로 떨어짐).
// Promise.resolve 로 한 번 감싸면 진짜 약속이 되고, 실패는 조용히 null 로 끝난다.
export function settleThenable<T>(source: PromiseLike<T> | null | undefined, onValue: (v: T) => void): void {
  if (source == null) return
  Promise.resolve(source).then(onValue, () => undefined)
}
