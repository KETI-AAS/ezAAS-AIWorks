// 상세 세 화면 시험 전용 가짜 서버(등록 서비스 읽기 길 + 엔진 입력 계약을 한 자리에서). 값은 지어낸 것이다.
//   node e2e/fixtures/detail-engine.mjs 3187
// 모델 71 = 회귀 · 도구를 사람이 고침 · 명판 지표 · 입력 다섯 칸 / 모델 55 = 분류 · 잰 지표 / 모델 80 = 준비 전(입력 계약 없음).
import http from "node:http"

const port = Number(process.argv[2] ?? 3187)
const at = "2026-12-04T11:00:00Z"
const feature = (name) => ({ name, dtype: "float", unit: null, is_required: true })

const model = (id, over) => ({
  ai_model_id: id, first_version_id: id, name: `견본 모델 ${id}`, task_type: "Regression", license: null, description: null, tags: [], created_at: at,
  version_count: 1, latest_version: { ai_model_version_id: id, version: "1.0", created_at: at },
  framework: "scikit-learn 1.7", algorithm: null, file_extension: ".cbm", program_language: "Python 3.12",
  metrics: {}, metrics_source: null, input_features: [], output_notes: ["Y1: 두께"],
  dataset: { ai_dataset_id: 9, name: "두께 견본 데이터셋" },
  pair: { aas_composition_id: id, aas_identifier: `urn:test:shell:${id}`, aas_version_label: "1.0" },
  serving: { readiness_state: "ready", modality: "tabular", problem_type: "regression" },
  ...over,
})

const MODELS = {
  71: model(71, {
    name: "두께 회귀 견본",
    metrics: { rmse: 0.0421, mae: 0.0312, mape: 1.25 },
    metrics_source: "aas",
    overrides: { ai_framework: { source: "user", value: "catboost", aas_value: "scikit-learn 1.7", conflict: "ai_framework", actor: 43, at } },
  }),
  55: model(55, { name: "고장 분류 견본", task_type: "Classification", framework: "CatBoost", metrics: { accuracy: 0.991, roc_auc: 0.9799 } }),
  80: model(80, { name: "준비 전 견본", framework: null, serving: null }),
}

const pairLine = (m) => ({
  aas_composition_id: m.ai_model_id, ai_model_id: m.ai_model_id, model_name: m.name, ai_dataset_id: 9, dataset_name: "두께 견본 데이터셋",
  aas_identifier: m.pair.aas_identifier, aas_version_label: "1.0", created_at: at,
})
const detail = (m) => ({
  overrides: {}, ...m,
  versions: [{ ai_model_version_id: m.ai_model_id, version: "1.0", created_at: at, metrics: m.metrics, framework: m.framework, algorithm: null }],
  pairs: [pairLine(m)], environment: null, environment_omitted: "missing",
})
const DATASET = {
  ai_dataset_id: 9, name: "두께 견본 데이터셋", task_type: "regression", license: null, description: null, tags: [], created_at: at,
  product_aas_identifier: "urn:test:dataset", version_count: 1, pair_count: 1, version: { aid_version_id: 8, version: "1.0", created_at: at },
  records: null, columns: null, file_size_bytes: null, file_format: null, labeled: true, label_classes: [], target: null,
  source: null, source_license: null, source_version: null, attribution: null, contact: {},
}
const datasetDetail = { ...DATASET, versions: [{ aid_version_id: 8, version: "1.0", created_at: at, records: null, columns: null }], pairs: [pairLine(MODELS[71]), pairLine(MODELS[55])], environment: null, environment_omitted: "missing" }

const spec = (id) => ({
  ai_model_version_id: id, prepared: true, modality: "tabular", problem_type: "regression",
  features: ["X1", "RATIO_2", "MIX3", "IN/OUT GAP", "AMBIENT_TEMP"].map(feature),
  output_contract: { element: "object", outputs: [{ name: "Y1", meaning: "두께" }] },
  provenance: "real",
})
const registration = (id) => ({
  ai_model_version_id: id, ai_model_id: id, name: MODELS[id].name, version: "1.0", task_type: MODELS[id].task_type, aas_composition_id: id,
  aas_identifier: MODELS[id].pair.aas_identifier, ai_dataset_id: 9, dataset_name: DATASET.name, created_at: at,
})

http
  .createServer((req, res) => {
    const send = (s, b) => {
      res.writeHead(s, { "content-type": "application/json" })
      res.end(JSON.stringify(b))
    }
    const p = (req.url ?? "").split("?")[0]
    const notFound = () => send(404, { error: { code: "registration.not_found", message: "없는 번호" } })
    let m
    // 등록 → 상세(0200): 화면이 보낸 머리글만 서비스처럼 풀어 90번 모델로 담는다. 값 검사 · DB 는 서비스 pytest 가 본다.
    if (p === "/model-registrations" && req.method === "POST") {
      const h = req.headers
      const text = (name) => (h[name] ? decodeURIComponent(h[name]) : null)
      MODELS[90] = model(90, {
        name: text("x-model-name"),
        description: text("x-model-summary"),
        tags: JSON.parse(text("x-model-keywords") ?? "[]"),
        visibility: h["x-visibility"] ?? null,
      })
      req.resume()
      return req.on("end", () => send(201, {
        ai_model_id: 90, ai_model_version_id: 90, aas_composition_id: 90, aas_instance_id: 90, prepare: null,
        prepare_error: { code: "prepare.unavailable", status: 503 }, skipped: [],
        dataset: { ai_dataset_id: 9, aid_version_id: 8, name: "두께 견본 데이터셋", version: "1.0", reused: true, notes: [] },
      }))
    }
    if (p === "/catalog/models") return send(200, { items: Object.values(MODELS) })
    if (p === "/catalog/datasets") return send(200, { items: [DATASET] })
    if (p === "/catalog/pairs") return send(200, { items: Object.values(MODELS).map(pairLine) })
    if ((m = /^\/catalog\/models\/(\d+)$/.exec(p))) return MODELS[m[1]] ? send(200, detail(MODELS[m[1]])) : notFound()
    if (p === "/catalog/datasets/9") return send(200, datasetDetail)
    if ((m = /^\/catalog\/pairs\/(\d+)$/.exec(p))) {
      const hit = MODELS[m[1]]
      if (!hit) return notFound()
      const { environment, environment_omitted, ...inner } = detail(hit)
      const { environment: _e, environment_omitted: _o, ...ds } = datasetDetail
      return send(200, { ...pairLine(hit), environment, environment_omitted, model: inner, dataset: ds })
    }
    if (p === "/model-registrations") return send(200, { items: [] })
    if ((m = /^\/model-registrations\/(\d+)$/.exec(p))) return MODELS[m[1]] ? send(200, registration(Number(m[1]))) : notFound()
    if ((m = /^\/model-versions\/(\d+)\/input-contract$/.exec(p))) {
      const id = Number(m[1])
      return send(200, id === 80 ? { ai_model_version_id: id, prepared: false, modality: null, problem_type: null, provenance: null } : spec(id))
    }
    if ((m = /^\/model-versions\/(\d+)$/.exec(p))) {
      const id = Number(m[1])
      return send(200, { ai_model_version_id: id, prepare: null, serving: null, readiness: id === 80 ? null : { state: "ready", missing: null, conflicts: null }, review: null })
    }
    send(404, { error: { code: "http.404", message: "Not Found" } })
  })
  .listen(port, "127.0.0.1", () => console.log(`detail fake engine ${port}`))
