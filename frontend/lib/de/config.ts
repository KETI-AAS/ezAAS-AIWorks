// 서버 전용. server-only 패키지가 없어 브라우저 번들에서는 여기서 던져 깨지게 한다.
if (typeof window !== "undefined") {
  throw new Error("lib/de/config.ts 는 서버에서만 불러올 수 있다")
}

// localhost 는 IPv6(::1)로 풀려 DE 에 못 닿을 수 있어 기본값을 숫자 주소로 둔다.
export function deApiUrl(): string {
  const raw = process.env.DE_API_URL?.trim() || "http://127.0.0.1:8000"
  return raw.replace(/\/+$/, "")
}

// 없으면 undefined. 이때는 머리글을 붙이지 않아 DE 가 400 request.invalid 로 알려 준다.
export function deDevActorUserId(): string | undefined {
  const v = process.env.DE_DEV_ACTOR_USER_ID?.trim()
  return v ? v : undefined
}

/** 엔진에 요청하는 사용자 번호(숫자). 설정이 없거나 숫자가 아니면 null. */
export function deViewerId(): number | null {
  const v = deDevActorUserId()
  return v && /^[0-9]+$/.test(v) ? Number(v) : null
}

