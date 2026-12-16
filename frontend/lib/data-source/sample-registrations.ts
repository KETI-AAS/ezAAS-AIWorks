/**
 * 견본의 등록 기록. 파일을 받지 않고 화면 서버의 메모리에만 적는다 — 서버를 다시 켜면 없어진다.
 *
 * 상태는 모델 제목의 낱말로 고른다(「추론 가능」 · 「어긋남」 · 「준비 실패」 · 「파일 큼」, 없으면 준비 중).
 * 한 번 적은 값은 읽을 때마다 같다. 시간이 지나 바뀌는 것은 없다.
 * 같은 Hub 항목을 다시 등록하면: 앞 등록이 준비를 못 마쳤으면 새 등록이 대신하고, 아니면 이미 등록됨(409)이다.
 */
import type { Readiness, Registered, RegisterAsk, RegistrationLookup, RegistrationView, RegResult } from "./contract"

const NOTE = "견본이에요. 파일은 보내지 않았고, 이 결과는 화면 서버를 다시 켜면 없어져요."
const MISSING_NOTE = "견본 결과는 화면 서버를 다시 켜면 없어져요."

type Store = { views: Map<number, RegistrationView>; latest: Map<number, number>; next: number }

// 등록 화면과 결과 주소는 다른 경로라 서버 묶음이 나뉠 수 있다 — 기록은 프로세스에 하나만 둔다.
const KEY = Symbol.for("aiworks.sample.registrations")
function store(): Store {
  const holder = globalThis as unknown as Record<symbol, Store | undefined>
  return (holder[KEY] ??= { views: new Map(), latest: new Map(), next: 9101 })
}

type Outcome = Pick<Registered, "prepare" | "prepare_error" | "hub_attachments"> & { readiness: Readiness | null; trainingDataset: unknown }

function outcomeOf(modelName: string, id: number): Outcome {
  const queued = { job_id: id, status: "queued" }
  if (modelName.includes("준비 실패"))
    return { prepare: null, prepare_error: { code: "prep.cannot_launch", status: null }, hub_attachments: null, readiness: null, trainingDataset: null }
  if (modelName.includes("어긋남"))
    return {
      prepare: queued,
      prepare_error: null,
      hub_attachments: null,
      readiness: { state: "risk", missing: [], conflicts: { output_names: { aas: ["predicted"], actual: ["y"] } } },
      trainingDataset: { state: "not_linked", reason: "target_unknown" },
    }
  if (modelName.includes("추론 가능"))
    return {
      prepare: queued,
      prepare_error: null,
      hub_attachments: { packed: 2, unmatched: 1, unmatched_reasons: { not_in_hub_aasx: 1 } },
      readiness: { state: "ready", missing: [], conflicts: {} },
      trainingDataset: { state: "linked" },
    }
  return { prepare: queued, prepare_error: null, hub_attachments: null, readiness: null, trainingDataset: null }
}

/** 새 등록이 대신할 수 있는 앞 등록: 준비를 시작하지 못했거나, 판정이 나왔는데 추론 가능이 아닌 것. */
const replaceable = (v: RegistrationView) => v.registered.prepare_error !== null || (v.readiness !== null && v.readiness.state !== "ready")

export function sampleRegister({ values }: RegisterAsk): RegResult<RegistrationView> {
  const s = store()
  const h = values.header
  if (h.modelName.includes("파일 큼")) return { ok: false, error: { status: 413, code: "registration.too_large", message: "sample: too large" } }

  const prior = s.views.get(s.latest.get(h.hubInstanceKey) ?? -1)
  if (prior && !replaceable(prior)) return { ok: false, error: { status: 409, code: "registration.aas_already_registered", message: "sample: already registered" } }

  const id = s.next++
  const { readiness, trainingDataset, ...outcome } = outcomeOf(h.modelName, id)
  const view: RegistrationView = {
    registered: {
      ai_model_id: id,
      ai_model_version_id: id,
      aas_composition_id: id,
      aas_instance_id: h.hubInstanceKey,
      ...outcome,
      skipped: [],
      dataset: { ai_dataset_id: id, aid_version_id: id, name: h.datasetTitle.trim(), version: "1", reused: false, notes: [] },
    },
    modelName: h.modelName.trim(),
    readiness,
    visibility: values.datasetCard.visibility,
    supersedes: prior ? prior.registered.ai_model_version_id : null,
    supersededBy: null,
    trainingDataset,
    note: NOTE,
  }
  if (prior) s.views.set(prior.registered.ai_model_version_id, { ...prior, supersededBy: id })
  s.views.set(id, view)
  s.latest.set(h.hubInstanceKey, id)
  return { ok: true, data: view }
}

export function sampleRegistration(versionId: number): RegistrationLookup {
  const view = store().views.get(versionId) ?? null
  return { view, note: view ? null : MISSING_NOTE }
}
