// 서버 전용. 올린 모델 판의 기준 입력(reference/input.json)을 등록 서비스에서 받아 입력 줄로 바꾼다.
// v1 등록(모델 파일 하나 + 데이터셋)은 이 기준 입력이 데이터셋 첫 줄에서 맞히는 열을 뺀 것이다(v1-bundle.ts · 0267).
if (typeof window !== "undefined") {
  throw new Error("lib/inference/reference-source.ts 는 서버에서만 불러올 수 있다")
}

import { getReferenceInput } from "@/lib/registry/registrations"

import type { InputField } from "./contract"
import { judgeReference } from "./reference-judge"
import type { SampleRows } from "./sample-notes"

const unavailable = (why: string): SampleRows => ({ rows: [], note: "", origin: "reference", unavailable: why })

function fromRows(inputs: InputField[], rows: unknown[], readFrom?: number): SampleRows {
  const v = judgeReference(inputs, rows)
  if ("notRows" in v) return unavailable("기준 입력의 줄이 표 형식(객체)이 아닙니다")
  // 「데이터셋 첫 줄」 이라 쓰지 않는다 — zip 으로 올린 판의 기준 입력은 올린 사람이 묶음에 넣은 것이다(0299 ㉠).
  const from = readFrom !== undefined ? { readFrom } : {}
  const note = rows.length > 1 ? `등록 때 담은 기준 입력 ${rows.length}줄 중 첫 줄` : "등록 때 담은 기준 입력"
  if ("missing" in v) return { rows: [], note, origin: "reference", missing: v.missing, ...from }
  if ("wrongType" in v) return { rows: [], note, origin: "reference", wrongType: v.wrongType, ...from }
  // 계약 입력에 없는 칸(정답 열 등)은 judgeReference 가 버렸다 — 무엇을 뺐는지 알린다.
  const cut = v.ignored.length > 0 ? ` · 모델이 받지 않아 뺀 칸: ${v.ignored.join(", ")}` : ""
  return { rows: v.rows, note: note + cut, origin: "reference", ...from }
}

// 등록 서비스가 저장소에 잠깐 못 닿았다(503 registration.store_unavailable · 재시도 표시)면 1초 뒤 한 번만 다시 읽는다.
// 서비스의 빠른 범위 읽기는 일부러 다시 하지 않으므로(요청 스레드를 오래 잡지 않게) 화면 쪽에서 한 번(0171 다시 걸음 · 05:04).
export const REFERENCE_RETRY_MS = 1000
export const shouldRetryReference = (r: { kind: string; code?: string }): boolean =>
  r.kind === "error" && r.code === "registration.store_unavailable"

export async function loadReferenceRows(versionId: number, inputs: InputField[]): Promise<SampleRows> {
  let r = await getReferenceInput(versionId)
  if (shouldRetryReference(r)) {
    await new Promise((done) => setTimeout(done, REFERENCE_RETRY_MS))
    r = await getReferenceInput(versionId)
  }
  switch (r.kind) {
    case "ready":
      return fromRows(inputs, r.rows, r.readFrom)
    case "missing":
      return unavailable("등록 때 기준 입력이 담기지 않았습니다")
    case "unreadable":
      return unavailable(`기준 입력을 읽지 못했습니다(${r.reason})`)
    case "not_found":
      return unavailable("기준 입력을 읽지 못했습니다(등록 서비스에 이 버전이 없습니다)")
    case "unreachable":
      return unavailable("기준 입력을 읽지 못했습니다(등록 서비스에 닿지 못했습니다)")
    case "timeout":
      return unavailable(`기준 입력을 읽지 못했습니다(등록 서비스가 ${r.seconds}초 안에 답하지 않았습니다)`)
    case "error":
      return unavailable(`기준 입력을 읽지 못했습니다(등록 서비스 응답 오류 ${r.code})`)
  }
}
