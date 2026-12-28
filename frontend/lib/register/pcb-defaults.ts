// PCB 기본값 (registry 0267 · 관제 12-08) — v1 등록 화면이 AAS 만으로 못 채우는 추론 칸을 메우는 규칙을 이 한 파일에 모은다.
// 회사 칸 이름은 여기에도 다른 코드에도 없다: 맞히는 열은 AAS(데이터셋 서브모델 TargetVariable)에서 읽고,
// 분류 값은 그 열을 사람이 고른 데이터셋 파일의 머리에서 찾아 그 열의 값에서 읽는다. React 없음.
import { parseCsv } from "@/lib/inference/csv"
import { DATASET_HEADER_ONLY, DATASET_NOT_UTF8, fileFault, textFault } from "@/lib/register/bundle/auto-input"

/** PCB 기본값: AAS 가 문제 종류를 정하지 못하면 회귀로 본다(PCB 모델은 회귀 — 회사 데이터 대장). AAS 가 정했으면 AAS 값을 쓴다. */
export const PCB_DEFAULT_PROBLEM = "regression"

/** 문제 종류 → 등록 화면 「Task」 칸의 처음 값(lib/registry-data taskTypes 의 글). 목록 · 상세 · 홈 거름 뱃지가 엔진 계약과 같게 한다. */
export const TASK_OF_PROBLEM: Readonly<Record<string, string>> = { classification: "Classification", regression: "Regression" }

/** 분류 값 수의 한도 — 서비스 한도(inferenceFieldsGap 의 256)와 같다. 넘으면 분류 열이 아니라고 보고 분류 값을 비운다. */
export const CLASS_VALUES_MAX = 256
/** 데이터셋 파일을 통째로 읽는 한도. 넘으면 앞부분만 읽는다(분류 값은 앞부분에서 모은다). */
export const LABEL_READ_BYTES = 50_000_000

export const LABELS_NOT_CSV = "데이터셋 파일이 CSV · 엑셀(xlsx)이 아니라 분류 값 · 기준 입력을 읽지 못합니다 — CSV 나 엑셀(xlsx) 파일을 골라 주세요"
export const LABELS_NO_TARGET = "AAS 에 맞히는 열(TargetVariable)이 없어 데이터셋 파일에서 분류 값을 읽지 못합니다"
export const LABELS_TARGET_MISSING = "AAS 의 맞히는 열이 데이터셋 파일 머리에 없습니다 — AAS 와 같은 데이터셋 파일을 골라 주세요"
export const LABELS_EMPTY = "데이터셋 파일에서 맞히는 열의 값이 모두 비어 있습니다 — 값이 든 데이터셋 파일을 골라 주세요"

/** 화면의 데이터셋 칸에는 없는 열 이름까지 말한다. */
export const targetMissingText = (name: string) => `데이터셋에 맞히는 열 「${name.trim()}」 이 없어요. 이 열이 있는 데이터셋을 올려 주세요.`

export type DatasetLabels = { ok: true; classValues: string[]; rows: number } | { ok: false; reason: string }

const isInteger = (v: string) => /^-?\d+$/.test(v)

/** 맞히는 열의 서로 다른 값. 모두 정수 글이면 수 순서, 아니면 글 순서. */
export function distinctValues(values: readonly string[]): string[] {
  const set = [...new Set(values.map((v) => v.trim()).filter((v) => v !== ""))]
  return set.every(isInteger) ? set.sort((a, b) => Number(a) - Number(b)) : set.sort()
}

export async function labelsFromDataset(file: Blob & { name: string }, target: string): Promise<DatasetLabels> {
  const want = target.trim()
  const wrong = fileFault(file)
  if (wrong) return { ok: false, reason: file.size === 0 ? wrong : LABELS_NOT_CSV }
  const cut = file.size > LABEL_READ_BYTES
  let text: string
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(await file.slice(0, LABEL_READ_BYTES).arrayBuffer(), { stream: cut })
  } catch {
    return { ok: false, reason: DATASET_NOT_UTF8 }
  }
  if (cut) text = text.slice(0, text.lastIndexOf("\n") + 1)
  const { headers, rows } = parseCsv(text.replace(/^\uFEFF/, ""))
  const at = headers.indexOf(want)
  const bad = textFault(text, rows.length, cut)
  if (bad || headers.length === 0) return { ok: false, reason: bad ?? DATASET_HEADER_ONLY }
  if (!want) return { ok: false, reason: LABELS_NO_TARGET }
  if (at < 0) return { ok: false, reason: LABELS_TARGET_MISSING }
  const values = distinctValues(rows.map((r) => r[at] ?? ""))
  if (values.length === 0) return { ok: false, reason: LABELS_EMPTY }
  // 값이 한도를 넘으면 분류 열이 아니다(회귀 모델은 늘 그렇다) — 분류 값을 비워 둔다. 분류 모델이면 등록 문이 「분류 값」 빈 칸으로 막는다.
  return { ok: true, classValues: values.length > CLASS_VALUES_MAX ? [] : values, rows: rows.length }
}
