// 서버 전용. 모델 id 로 개발 시드 AAS 파일(dev-data/aas)을 읽어 계약으로 바꾼다. DeployEngine 에 묶이지 않은 모델 · 견본에만 쓴다.
if (typeof window !== "undefined") {
  throw new Error("lib/inference/dev-seed-contract.ts 는 서버에서만 불러올 수 있다")
}

import { readFile } from "node:fs/promises"
import path from "node:path"

import type { ContractResult } from "./contract"
import { readContractFromAas } from "./aas/read-contract"
import { SUBMODEL_ID_SHORT } from "./aas/slots"

const MODEL_ID = /^[a-z0-9-]+$/

// 요청마다 읽는다. 파일을 고치면 서버를 다시 띄우지 않아도 반영된다.
export async function loadDevSeedContract(modelId: string): Promise<ContractResult> {
  const fail = (message: string): ContractResult => ({ ok: false, source: "aas", problems: [{ path: SUBMODEL_ID_SHORT, message }] })
  if (!MODEL_ID.test(modelId)) return fail("모델 id 형식이 올바르지 않다.")
  let text: string
  try {
    text = await readFile(path.join(process.cwd(), "dev-data", "aas", `${modelId}.json`), "utf8")
  } catch {
    return fail("이 모델의 AAS 에 InferenceInterface 서브모델이 없다.")
  }
  let doc: unknown
  try {
    doc = JSON.parse(text)
  } catch {
    return fail("이 모델의 AAS 파일이 올바른 JSON 이 아니다.")
  }
  return readContractFromAas(doc)
}
