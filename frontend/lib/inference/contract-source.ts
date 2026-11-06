// 서버 전용. 모델 id 로 AAS JSON 을 읽어 계약으로 바꾼다.
// 계약의 출처를 바꿀 때(개발용 파일 -> DE 경로) 고치는 곳은 이 파일 하나다.
if (typeof window !== "undefined") {
  throw new Error("lib/inference/contract-source.ts 는 서버에서만 불러올 수 있다")
}

import { readFile } from "node:fs/promises"
import path from "node:path"

import type { ContractResult } from "./contract"
import { readContractFromAas } from "./aas/read-contract"
import { SUBMODEL_ID_SHORT } from "./aas/slots"

const MODEL_ID = /^[a-z0-9-]+$/

// 요청마다 읽는다. 파일을 고치면 서버를 다시 띄우지 않아도 반영된다.
export async function loadContract(modelId: string): Promise<ContractResult> {
  if (!MODEL_ID.test(modelId)) {
    return { ok: false, problems: [{ path: SUBMODEL_ID_SHORT, message: "모델 id 형식이 올바르지 않다." }] }
  }
  let text: string
  try {
    text = await readFile(path.join(process.cwd(), "dev-data", "aas", `${modelId}.json`), "utf8")
  } catch {
    return {
      ok: false,
      problems: [{ path: SUBMODEL_ID_SHORT, message: "이 모델의 AAS 에 InferenceInterface 서브모델이 없다." }],
    }
  }
  let doc: unknown
  try {
    doc = JSON.parse(text)
  } catch {
    return { ok: false, problems: [{ path: SUBMODEL_ID_SHORT, message: "이 모델의 AAS 파일이 올바른 JSON 이 아니다." }] }
  }
  return readContractFromAas(doc)
}
