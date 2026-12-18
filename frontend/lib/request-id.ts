// 출처: develop 535096b frontend/lib/request-id.ts
// 서버 전용. 화면 서버가 요청 ID 의 시작점이다 — 엔진 리포 src/aas_engine/ops/httpapi/request_id.py 와 같은 규칙.
// 들어온 X-Request-ID 가 UUID(하이픈 36자, 소문자로 다시 쓴 꼴이 같음)면 그 소문자 꼴을, 아니면 새로 만든다.
// 정한 값은 엔진 · Registry 서비스로 가는 모든 부름에 X-Request-ID 로 붙고, 화면 응답 머리글로도 돌아간다.
// 브라우저가 보낸 옛 이름(x-trace-id)은 읽지도 넘기지도 않는다.
if (typeof window !== "undefined") {
  throw new Error("lib/request-id.ts 는 서버에서만 불러올 수 있다")
}

import { log } from "@/lib/log"

export const REQUEST_ID_HEADER = "X-Request-ID"

const UUID_TEXT = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/

// UUID(하이픈 36자) 글이면 소문자 꼴을, 아니면 null. 줄바꿈 · 길이 다름 · `{…}` · `urn:` 꼴은 받지 않는다.
export function parseRequestId(value: string | null | undefined): string | null {
  if (value == null || value.length !== 36 || !UUID_TEXT.test(value)) return null
  return value.toLowerCase()
}

export function requestIdOf(request: { headers: { get(name: string): string | null } }): string {
  return parseRequestId(request.headers.get(REQUEST_ID_HEADER)) ?? crypto.randomUUID()
}

// 경로 틀: 숫자만인 조각은 :id 로 접는다(값이 로그에 새지 않게, 번호도 틀로만 적는다).
export function routePattern(path: string): string {
  return path
    .split("/")
    .map((seg) => (/^\d+$/.test(seg) ? ":id" : seg))
    .join("/")
}

// 경로 한 줄의 틀: 요청 ID 를 정하고, 처리가 끝나면 응답 머리글에 붙이고 proxy_done 한 줄을 남긴다.
// ms 는 위로 부름이 응답(머리글)을 줄 때까지 — 스트림 본문이 끝날 때까지가 아니다.
export async function withRequestId(
  request: { headers: { get(name: string): string | null } },
  route: string,
  run: (requestId: string) => Promise<Response>,
): Promise<Response> {
  const requestId = requestIdOf(request)
  const started = Date.now()
  let res: Response
  try {
    res = await run(requestId)
  } catch (e) {
    log.error({
      logger: "screen.proxy",
      traceId: requestId,
      msg: `proxy_failed route=${route} ms=${Date.now() - started}`,
      exc: e instanceof Error ? e.name : "Error",
    })
    throw e
  }
  res.headers.set(REQUEST_ID_HEADER, requestId)
  log.info({
    logger: "screen.proxy",
    traceId: requestId,
    msg: `proxy_done route=${route} status=${res.status} ms=${Date.now() - started}`,
  })
  return res
}
