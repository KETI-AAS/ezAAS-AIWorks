// 서버 전용. 화면 서버가 서비스 · 엔진으로 보내는 요청의 「누가」 머리글을 붙이는 단 한 곳(0279).
// 브라우저가 보낸 같은 이름 머리글은 어떤 경우에도 넘어가지 않는다 — 먼저 지우고 서버가 정한 값만 둔다.
// 새 중계를 만들 때도 머리글 이름을 직접 쓰지 말고 이 함수를 쓴다(actor-header.structure.test.ts 가 이름이 다른 곳에 있으면 실패한다).
import { deDevActorUserId } from "@/lib/de/config"

const ACTOR_HEADER = "x-actor-user-id"
const RELAY_TOKEN_HEADER = "x-aiworks-relay-token"

/** registry = 등록 서비스(model-registry · input-files): 행위자 + 서버 사이 비밀. engine = 엔진(DE): 행위자만 — 비밀을 다른 신뢰 영역에 보내지 않는다. */
export type ActorTarget = "registry" | "engine"

/** 서비스와 나누는 서버 사이 비밀. 값은 사람만 서버 환경에 넣는다. 비어 있으면 undefined(검사를 끈 서비스와 맞춤). */
export function registryRelayToken(): string | undefined {
  const v = process.env.REGISTRY_RELAY_TOKEN?.trim()
  return v ? v : undefined
}

/** headers 에 서버가 정한 행위자(registry 면 비밀도)만 둔다. 들어온 같은 이름은 먼저 지운다. 행위자 값을 돌려준다(없으면 undefined). */
export function setServerActor(headers: Headers, target: ActorTarget): string | undefined {
  headers.delete(ACTOR_HEADER)
  headers.delete(RELAY_TOKEN_HEADER)
  const actor = deDevActorUserId()
  if (actor) headers.set(ACTOR_HEADER, actor)
  const token = target === "registry" ? registryRelayToken() : undefined
  if (token) headers.set(RELAY_TOKEN_HEADER, token)
  return actor
}

/** fetch 의 headers 에 바로 쓰는 꼴(들어온 요청이 없는 서버 안 호출). */
export function serverActorRecord(target: ActorTarget): Record<string, string> {
  const h = new Headers()
  setServerActor(h, target)
  return Object.fromEntries(h.entries())
}
