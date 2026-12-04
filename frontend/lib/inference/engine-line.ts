// 추론 화면 머리의 「프레임워크 · 알고리즘」 한 줄을 만드는 순수 함수. React · fetch 없음.
// 값(프레임워크 · 알고리즘 이름)은 제품 · 알고리즘 이름이라 번역하지 않고 그대로 둔다. 상세 화면 「지원 환경」 과 같은 값이다.

const NONE = "—"

// 비었거나 「—」 면 없는 값으로 본다.
const clean = (v: string | null | undefined): string | null => {
  const t = (v ?? "").trim()
  return t === "" || t === NONE ? null : t
}

// 둘 다 있으면 「프레임워크 A · 알고리즘 B」, 하나만 있으면 그것만, 둘 다 없으면 null(줄을 그리지 않는다).
export function engineLineOf(framework: string | null | undefined, algorithm: string | null | undefined): string | null {
  const parts = [clean(framework) && `프레임워크 ${clean(framework)}`, clean(algorithm) && `알고리즘 ${clean(algorithm)}`].filter((p): p is string => !!p)
  return parts.length > 0 ? parts.join(" · ") : null
}
