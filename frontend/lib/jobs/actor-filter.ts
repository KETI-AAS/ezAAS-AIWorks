// 중계(/api/admin/jobs)가 엔진 작업 목록 질의에 사용자 거름을 붙이는 자리 — 이 한 곳뿐이다.
// 지금은 로그인이 흉내라(모든 요청이 개발용 actor 하나) 거르지 않는다(사람 2026-11-17 「로그인 때 넣을 자리만」): 질의를 그대로 둔다.
// 로그인이 들어오면 ENFORCE 를 켜고 actor 를 그 사용자 번호로 바꾼다 — 부르는 쪽은 바뀌지 않는다.
export const ENFORCE_ACTOR_FILTER = false

/** search 는 「?」 로 시작하거나 빈 글. enforce 면 user_id 를 actor 하나로 맞춘다(부른 쪽이 준 user_id 는 버린다). 아니면 그대로. */
export function jobsQueryFor(search: string, actor: string | null, enforce: boolean = ENFORCE_ACTOR_FILTER): string {
  if (!enforce || !actor) return search
  const params = new URLSearchParams(search)
  params.set("user_id", actor)
  return `?${params.toString()}`
}
