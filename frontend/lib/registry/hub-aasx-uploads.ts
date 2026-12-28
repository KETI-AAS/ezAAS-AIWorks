// 서버 전용. 「Hub 항목 번호 → 먼저 올려 둔 AASX 지문」 설정(AIWORKS_HUB_AASX_UPLOADS)을 읽는다(쓰기 6).
// 형식: "<번호>:<지문>[,<번호>:<지문>…]" — 번호는 양의 정수(서비스의 Hub 번호 규칙), 지문은 소문자 hex 64자.
// 꼴이 틀린 줄은 버리고 한 번만 알린다(로그에는 값이 아니라 줄 수만 싣는다). 설정이 없으면 아무것도 바꾸지 않는다.
import { hubAasxUploadsRaw } from "@/lib/config"
import { log } from "@/lib/log"

const KEY = /^[1-9][0-9]{0,17}$/
const SHA = /^[0-9a-f]{64}$/

export type HubAasxUploads = { map: ReadonlyMap<string, string>; bad: number }

/** 글 → 번호(글) → 지문. 빈 조각(끝 쉼표)은 세지 않고, 꼴이 틀리거나 같은 번호가 다시 나오면 bad 로 센다. */
export function parseHubAasxUploads(raw: string | undefined): HubAasxUploads {
  const map = new Map<string, string>()
  let bad = 0
  for (const piece of (raw ?? "").split(",")) {
    const text = piece.trim()
    if (!text) continue
    const at = text.indexOf(":")
    const key = at < 0 ? "" : text.slice(0, at).trim()
    const sha = at < 0 ? "" : text.slice(at + 1).trim()
    if (!KEY.test(key) || !SHA.test(sha) || map.has(key)) {
      bad += 1
      continue
    }
    map.set(key, sha)
  }
  return { map, bad }
}

let seenRaw: string | undefined
let seen: HubAasxUploads = { map: new Map(), bad: 0 }

function current(): HubAasxUploads {
  const raw = hubAasxUploadsRaw()
  if (raw === seenRaw) return seen
  seenRaw = raw
  seen = parseHubAasxUploads(raw)
  if (seen.bad > 0) log.warning({ logger: "screen.config", msg: `hub_aasx_uploads_ignored entries=${seen.bad}` }) // 값이 바뀔 때마다 한 번
  return seen
}

/** 등록 요청의 Hub 번호 머리글 값 → 먼저 올려 둔 AASX 의 지문. 설정에 없으면 null(요청은 그대로). */
export function hubAasxShaFor(hubInstanceKey: string | null): string | null {
  const key = hubInstanceKey?.trim()
  return key ? (current().map.get(key) ?? null) : null
}
