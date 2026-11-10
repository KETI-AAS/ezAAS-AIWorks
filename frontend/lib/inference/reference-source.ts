// 서버 전용. 올린 모델 판의 기준 입력(reference/input.json)을 등록 서비스에서 받아 입력 줄로 바꾼다.
if (typeof window !== "undefined") {
  throw new Error("lib/inference/reference-source.ts 는 서버에서만 불러올 수 있다")
}

import { getReferenceInput } from "@/lib/registry/registrations"

import type { InputField } from "./contract"
import { judgeReference } from "./reference-judge"
import type { SampleRows } from "./sample-notes"

const unavailable = (why: string): SampleRows => ({ rows: [], note: "", origin: "reference", unavailable: why })

function fromRows(inputs: InputField[], rows: unknown[]): SampleRows {
  const v = judgeReference(inputs, rows)
  if ("notRows" in v) return unavailable("기준 입력 줄이 표 줄(객체)이 아니다")
  const note = `묶음의 기준 입력(reference/input.json) ${rows.length}줄`
  if ("missing" in v) return { rows: [], note, origin: "reference", missing: v.missing }
  if ("wrongType" in v) return { rows: [], note, origin: "reference", wrongType: v.wrongType }
  const cut = v.ignored.length > 0 ? ` · 명세에 없어 뺀 칸: ${v.ignored.join(", ")}` : ""
  return { rows: v.rows, note: note + cut, origin: "reference" }
}

export async function loadReferenceRows(versionId: number, inputs: InputField[]): Promise<SampleRows> {
  const r = await getReferenceInput(versionId)
  switch (r.kind) {
    case "ready":
      return fromRows(inputs, r.rows)
    case "missing":
      return unavailable("묶음에 reference/input.json 이 없다")
    case "unreadable":
      return unavailable(`기준 입력을 못 읽음(${r.reason})`)
    case "not_found":
      return unavailable("기준 입력을 못 읽음(등록 서비스에 이 판이 없다)")
    case "unreachable":
      return unavailable("기준 입력을 못 읽음(등록 서비스에 닿지 못했다)")
    case "timeout":
      return unavailable(`기준 입력을 못 읽음(등록 서비스가 ${r.seconds}초 안에 답하지 않았다)`)
    case "error":
      return unavailable(`기준 입력을 못 읽음(등록 서비스 응답 오류 ${r.code})`)
  }
}
