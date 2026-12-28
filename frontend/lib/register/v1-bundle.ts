// v1 등록 화면의 「모델 파일 하나 + 데이터셋 파일」 → 엔진 묶음 zip (registry 0267). React 없음.
// 묶음 짜기는 우리 화면(Registry 09ba2fc lib/register/bundle/*)을 그대로 옮긴 조각을 부른다 — 여기는 잇는 일만 한다:
//   데이터셋 첫 줄(맞히는 열 뺌) → 기준 입력 · 확장자 → 실행 코드 도구 · 분류 값 → meta.json · entry.py 는 화면 서버 /api/bundle-entry.
// 기준 답은 받지 않는다(없으면 엔진이 답 대조 없이 준비한다).
import { autoTable, readDatasetHead, tableRead } from "@/lib/register/bundle/auto-input"
import { buildBundle, type Built } from "@/lib/register/bundle/assemble"
import { pickHead } from "@/lib/register/bundle/input-columns"
import { judgeMaterials } from "@/lib/register/bundle/materials"
import { extensionOf } from "@/lib/register/bundle/tools"

export type BundleAsk = {
  model: File
  dataset: File
  /** AAS 의 맞히는 열(데이터셋 머리에서 빼는 열) */
  target: string
  problem: string
  classValues: string[]
  /** AAS 모델 명판의 도구 글(비어 있을 수 있다) */
  aasTool: string
  /** 화면에서 고른 입력 열. 없으면 예전처럼 맞히는 열을 뺀 전부 */
  inputColumns?: readonly string[] | null
}

const fail = (code: string, message: string): Built => ({ ok: false, error: { status: 0, code, message } })

/** ONNX 는 칸을 이름이 아니라 자리로 받는다. 이 화면은 AAS 입력 순서를 넘기지 않아, 데이터셋 열 순서가 다르면 틀린 채로 등록된다 — 순서를 넘기게 될 때까지 막는다. */
export const ONNX_NOT_HERE = "ONNX 모델은 이 화면에서 아직 등록할 수 없습니다"

export async function bundleFromDataset(a: BundleAsk): Promise<Built> {
  if (extensionOf(a.model.name) === ".onnx") return fail("registration.bundle_materials_missing", ONNX_NOT_HERE)
  const read = await readDatasetHead(a.dataset, a.target)
  if (!read.ok) return fail("registration.reference_input_unreadable", read.reason)
  const head = a.inputColumns ? pickHead(read, a.inputColumns) : read
  if (!head) return fail("registration.bundle_materials_missing", "모델 입력으로 쓸 열을 하나 이상 골라 주세요.")
  const judged = judgeMaterials({
    modelFileName: a.model.name,
    entry: null,
    requirements: null,
    input: tableRead(autoTable(head, null, {})),
    answer: null,
    answerPicked: false,
    target: a.target,
    problem: a.problem,
    classValues: a.classValues,
    aasTool: a.aasTool,
  })
  if (!judged.materials) return fail("registration.bundle_materials_missing", judged.gap ?? "모델 파일과 기준 입력이 있어야 등록할 수 있습니다.")
  return buildBundle(a.model, judged.materials)
}
