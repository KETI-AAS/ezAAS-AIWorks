// 엔진의 모델 판 GET 여럿을 읽는 순수 부분 — 답 → 「읽음 · 없음 · 못 읽음」, 그리고 한 번에 몇 개씩만 보낸다. React 없음.
import type { DeResult, ModelVersionStatus } from "@/lib/de/client"

import type { VersionRead } from "./admin-rows"

/** 동시에 보내는 모델 판 읽기의 수. */
export const READ_AT_ONCE = 6

export function readOf(r: DeResult<ModelVersionStatus>): VersionRead {
  if (r.kind === "ok") return { kind: "ok", view: r.data }
  // 404 는 엔진에 그 판이 없는 것, 그 밖(503 · 닿지 못함 · 500)은 모르는 것이다.
  return r.kind === "error" && r.status === 404 ? { kind: "missing" } : { kind: "unreadable" }
}

/** ids 를 atOnce 개씩 읽고 끝나는 대로 onRead 에 준다. 한 건이 던져도 나머지는 읽는다. */
export async function readVersions(
  ids: readonly number[],
  get: (id: number) => Promise<DeResult<ModelVersionStatus>>,
  onRead: (id: number, read: VersionRead) => void,
  atOnce: number = READ_AT_ONCE,
): Promise<void> {
  const queue = [...ids]
  const worker = async () => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      let read: VersionRead
      try {
        read = readOf(await get(id))
      } catch {
        read = { kind: "unreadable" }
      }
      onRead(id, read)
    }
  }
  await Promise.all(Array.from({ length: Math.min(atOnce, queue.length) }, worker))
}
