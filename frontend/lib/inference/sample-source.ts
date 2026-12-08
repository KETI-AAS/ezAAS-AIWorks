// 서버 전용. 모델 id 로 시험 데이터 CSV 를 읽어 입력 줄로 바꾼다. 파일이 없으면 null.
if (typeof window !== "undefined") {
  throw new Error("lib/inference/sample-source.ts 는 서버에서만 불러올 수 있다")
}

import { readFile } from "node:fs/promises"
import path from "node:path"

import type { InputField } from "./contract"
import { parseCsv } from "./csv"
import { SAMPLE_NOTES, type SampleRows } from "./sample-notes"
import { judgeSample, type SampleVerdict } from "./sample-judge"

const MODEL_ID = /^[a-z0-9-]+$/

// 요청마다 읽는다. 계약에 없는 칸(정답 칸 등)은 버리고, 필수 칸이 빠진 파일은 없는 열 이름을 알린다(이름을 맞춰 바꾸지 않는다).
export type SampleLoad = SampleVerdict

export async function loadSampleRows(modelId: string, inputs: InputField[]): Promise<SampleLoad> {
  if (!MODEL_ID.test(modelId)) return null
  let text: string
  try {
    text = await readFile(path.join(process.cwd(), "dev-data", "samples", `${modelId}.csv`), "utf8")
  } catch {
    return null
  }
  const parsed = parseCsv(text)
  if (parsed.rows.length === 0) return null
  return judgeSample(inputs, parsed)
}

// 견본 모델의 화면용 견본 줄. 견본 파일이 없으면 null.
export async function loadSampleScreenRows(modelId: string, inputs: InputField[]): Promise<SampleRows | null> {
  const loaded = await loadSampleRows(modelId, inputs)
  if (!loaded) return null
  const note = SAMPLE_NOTES[modelId] ?? ""
  return "rows" in loaded ? { rows: loaded.rows, note, origin: "sample" } : { rows: [], note, origin: "sample", missing: loaded.missing }
}
