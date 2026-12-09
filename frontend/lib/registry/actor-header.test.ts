import { afterEach, beforeEach, expect, test, vi } from "vitest"

import { serverActorRecord, setServerActor } from "./actor-header"

// 시험 글 안의 가짜 값. 실제 비밀은 사람만 서버 환경에 넣는다.
const FAKE_TOKEN = "fake-relay-token-for-test"

beforeEach(() => {
  vi.stubEnv("DEPLOY_ENGINE_DEV_ACTOR_USER_ID", "42")
  vi.stubEnv("REGISTRY_RELAY_TOKEN", FAKE_TOKEN)
})
afterEach(() => vi.unstubAllEnvs())

const forged = () =>
  new Headers([
    ["X-Actor-User-Id", "999"],
    ["x-aiworks-relay-token", "guess"],
    ["Content-Type", "application/zip"],
  ])

test("registry: 들어온 행위자 · 토큰 머리글(대소문자 무관)을 지우고 서버값만 둔다. 다른 머리글은 건드리지 않는다", () => {
  const h = forged()
  expect(setServerActor(h, "registry")).toBe("42")
  expect(h.get("x-actor-user-id")).toBe("42")
  expect(h.get("X-AIWORKS-RELAY-TOKEN")).toBe(FAKE_TOKEN)
  expect(h.get("content-type")).toBe("application/zip")
})

test("engine: 행위자만 둔다. 서버 사이 비밀은 엔진에 보내지 않고 들어온 것도 지운다", () => {
  const h = forged()
  setServerActor(h, "engine")
  expect(h.get("x-actor-user-id")).toBe("42")
  expect(h.has("x-aiworks-relay-token")).toBe(false)
})

test("서버값이 없으면 지우기만 한다: 꾸민 값이 남지 않고 빈 머리글도 만들지 않는다", () => {
  vi.stubEnv("DEPLOY_ENGINE_DEV_ACTOR_USER_ID", "")
  vi.stubEnv("REGISTRY_RELAY_TOKEN", "  ")
  const h = forged()
  expect(setServerActor(h, "registry")).toBeUndefined()
  expect(h.has("x-actor-user-id")).toBe(false)
  expect(h.has("x-aiworks-relay-token")).toBe(false)
})

test("같은 이름을 여러 번 넣어 보내도 하나만 남는다", () => {
  const h = new Headers()
  h.append("x-actor-user-id", "1")
  h.append("x-actor-user-id", "2")
  setServerActor(h, "registry")
  expect(h.get("x-actor-user-id")).toBe("42")
})

test("serverActorRecord: 서버 안 호출용 꼴", () => {
  expect(serverActorRecord("registry")).toEqual({ "x-actor-user-id": "42", "x-aiworks-relay-token": FAKE_TOKEN })
  expect(serverActorRecord("engine")).toEqual({ "x-actor-user-id": "42" })
})
