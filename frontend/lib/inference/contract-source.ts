// 서버 전용. 엔진 판 번호로 서빙 명세(입력 명세 + 판 상태)를 읽어 추론 계약으로 바꾼다. 엔진 전용이라 개발 AAS 로 돌아가지 않는다.
if (typeof window !== "undefined") {
  throw new Error("lib/inference/contract-source.ts 는 서버에서만 불러올 수 있다")
}

import type { InputContractView, ModelVersionStatus } from "@/lib/deploy-engine/client"
import { deployEngineUrl } from "@/lib/config"
import { serverActorRecord } from "@/lib/registry/actor-header"
import type { ContractResult } from "./contract"
import { readContractFromDeployEngine } from "./deploy-engine/read-contract"

type Fetched = { ok: true; data: unknown } | { ok: false; detail: string }

async function getEngine(url: string, requestId?: string): Promise<Fetched> {
  const headers: Record<string, string> = serverActorRecord("engine")
  if (requestId) headers["x-request-id"] = requestId
  let res: Response
  try {
    res = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
      headers,
    })
  } catch {
    return { ok: false, detail: "상태 연결 실패" }
  }
  let body: unknown = null
  try {
    body = await res.json()
  } catch {
    // JSON 이 아니면 상태만으로 다룬다.
  }
  if (!res.ok) {
    const code = (body as { error?: { code?: unknown } } | null)?.error?.code
    return { ok: false, detail: `상태 ${res.status}${typeof code === "string" ? `, 코드 ${code}` : ""}` }
  }
  if (typeof body !== "object" || body === null) return { ok: false, detail: "상태 JSON 아님" }
  return { ok: true, data: body }
}

function engineFail(detail: string): ContractResult {
  return {
    ok: false,
    source: "engine",
    problems: [{ path: "engine", message: `AI 엔진에서 입력 명세를 읽지 못했다(${detail}).` }],
  }
}

async function loadFromEngine(versionId: number, requestId?: string): Promise<ContractResult> {
  const base = `${deployEngineUrl()}/model-versions/${versionId}`
  const [spec, version] = await Promise.all([getEngine(`${base}/input-contract`, requestId), getEngine(base, requestId)])
  if (!spec.ok) return engineFail(spec.detail)
  const view = spec.data as InputContractView
  // 판 상태는 「왜 아직 못 쓰나」를 말할 때만 쓴다. 명세가 준비됐으면 그 읽기가 실패해도 막지 않는다.
  if (view.prepared === true) return readContractFromDeployEngine(view, null, versionId)
  if (!version.ok) return engineFail(version.detail)
  return readContractFromDeployEngine(view, version.data as ModelVersionStatus, versionId)
}

// 요청마다 읽는다. 엔진 판이 바뀌어도 서버를 다시 띄우지 않아 반영된다. 화면 id 는 모른다(고르는 곳은 부르는 쪽).
export async function loadContract(versionId: number, requestId?: string): Promise<ContractResult> {
  return loadFromEngine(versionId, requestId)
}
