// 서버 전용. 등록된 판이 어느 Hub Instance 에서 왔는지 찾아 등록 4단계가 앞 단계와 같은 Instance 정보를 보이게 한다.
// 등록 행에는 Instance 번호가 없다. 대신 등록의 유일 열쇠인 (AAS 식별자, 판 이름)이 같은 Instance 를 찾는다.
// 딱 하나로 정해지지 않으면(지워짐 · 고쳐짐 · 여럿) 등록 때 저장한 AAS 로 채우고, 모르는 작성자 · 업데이트 날짜는 비운다.
import { registryEngineUrl } from "@/lib/config"
import { aasVersionLabel, instanceFacts, type InstanceFacts } from "@/lib/register/instance-facts"

import { serverActorRecord } from "./actor-header"
import { getCatalogModel } from "./catalog"
import { toAasEnvironment } from "./catalog-adapter"
import type { RegistrationRow } from "./registrations"

type HubLine = { instance_key: number; name: string; aas_identifier: string | null; updated_at: string | null; uploader_login?: string | null }

async function read<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${registryEngineUrl()}${path}`, { cache: "no-store", headers: serverActorRecord("registry") })
    return res.ok ? ((await res.json()) as T) : null
  } catch {
    return null
  }
}

async function fromHub(row: RegistrationRow): Promise<InstanceFacts | null> {
  if (!row.aas_identifier || !row.aas_version_label) return null
  const list = await read<{ items?: HubLine[] }>(`/hub-instances?q=${encodeURIComponent(row.aas_identifier)}&limit=50`)
  const lines = (list?.items ?? []).filter((i) => i.aas_identifier === row.aas_identifier)
  const found = await Promise.all(
    lines.map(async (line) => {
      const env = toAasEnvironment((await read<{ environment?: unknown }>(`/hub-instances/${line.instance_key}/environment`))?.environment)
      return env && aasVersionLabel(env) === row.aas_version_label ? instanceFacts(line, env) : null
    }),
  )
  const hits = found.filter((f): f is InstanceFacts => f !== null)
  return hits.length === 1 ? hits[0] : null
}

export async function sourceInstance(row: RegistrationRow): Promise<InstanceFacts> {
  const hub = await fromHub(row)
  if (hub) return hub
  const model = await getCatalogModel(row.ai_model_version_id)
  const env = model.kind === "ok" ? toAasEnvironment(model.data.environment) : null
  const name = env?.assetAdministrationShells?.[0]?.idShort || row.name
  return env ? instanceFacts({ name, updated_at: null }, env) : { name, author: "", version: "", updated_at: null }
}
