// 서버 쪽 계약 읽기만 받는 가짜 엔진. 추론 화면은 서버가 엔진에서 입력 명세를 읽어 그리므로(브라우저 응답 가로채기로는 바꿀 수 없다)
// 엔진 없이 화면을 시험할 때만 쓴다. 그 밖의 경로는 404. 브라우저가 부르는 답(서빙 상태 · 추론)은 시험이 page.route 로 흉내 낸다.
//   node e2e/fixtures/fake-engine.mjs 3158
//   DE_API_URL=http://127.0.0.1:3158 DE_BINDINGS='{"predictive-maintenance":{"versionId":2,"compositionId":3}}' next start -H 127.0.0.1 -p 3157
// 등록 서비스의 읽기(GET /model-registrations · /model-registrations/{판})도 같은 가짜가 받는다 — 등록 결과 주소 · 학습 시작 화면의 모델 목록이 서버에서 읽는다.
//   REGISTRY_MODEL_REGISTRY_URL=http://127.0.0.1:3158 (사람 스택의 8102 에 닿지 않게 반드시 준다)
// 읽기 길(GET /catalog/models · /catalog/models/{판})도 받는다 — 모델 11 하나에 버전 둘(첫 버전 2 · 둘째 버전 22). 어느 판 번호로 읽어도 같은 모델의 상세다(실제 서비스와 같다).
import http from "node:http"

const port = Number(process.argv[2] ?? 3158)
const SPEC = {
  ai_model_version_id: 2,
  prepared: true,
  modality: "tabular",
  problem_type: "classification",
  features: [{ name: "Air temperature [K]", dtype: "float", is_required: true }],
  output_contract: { element: "number", outputs: [{ name: "Machine failure" }] },
  provenance: "real",
}
const VERSION = { ai_model_version_id: 2, prepare: null, serving: { state: "off", desired_state: "off", changed_at: null }, readiness: { state: "ready" } }

const dataset = { ai_dataset_id: 5, name: "e2e 데이터", product_aas_identifier: null, undecided: false, current_aid_version_id: 8, current_version: "1.0" }
const row = (versionId, composition, name) => ({
  ai_model_version_id: versionId,
  ai_model_id: 11,
  name,
  task_type: "Classification",
  created_at: "2026-11-26T01:00:00Z",
  aas_composition_id: composition,
  aas_identifier: null,
  aas_version_label: "1.0",
  dataset,
})
const REGISTRATIONS = [row(2, 3, "e2e 학습 모델"), row(22, 33, "e2e 등록 모델")]

// 읽기 길의 모델 11(버전 둘). 판 목록은 최신이 앞이다.
const CATALOG_MODEL = {
  ai_model_id: 11,
  first_version_id: 2,
  name: "e2e 버전 둘 모델",
  task_type: "Classification",
  license: null,
  description: null,
  tags: [],
  created_at: "2026-11-26T01:00:00Z",
  version_count: 2,
  latest_version: { ai_model_version_id: 22, version: "train-9", created_at: "2026-11-26T02:00:00Z" },
  framework: null,
  algorithm: null,
  file_extension: null,
  program_language: null,
  metrics: {},
  input_features: [],
  output_notes: [],
  dataset: null,
  pair: null,
  serving: null,
}
const CATALOG_VERSIONS = [
  { ai_model_version_id: 22, version: "train-9", created_at: "2026-11-26T02:00:00Z", metrics: {}, framework: null, algorithm: null },
  { ai_model_version_id: 2, version: "1.0", created_at: "2026-11-26T01:00:00Z", metrics: {}, framework: null, algorithm: null },
]

http
  .createServer((req, res) => {
    const send = (s, b) => {
      res.writeHead(s, { "content-type": "application/json" })
      res.end(JSON.stringify(b))
    }
    const p = (req.url ?? "").split("?")[0]
    if (p === "/model-registrations") return send(200, { items: REGISTRATIONS })
    const reg = /^\/model-registrations\/(\d+)$/.exec(p)
    if (reg) {
      const hit = REGISTRATIONS.find((r) => r.ai_model_version_id === Number(reg[1]))
      return hit ? send(200, hit) : send(404, { error: { code: "registration.not_found", message: "등록된 모델 판이 없다" } })
    }
    if (p === "/catalog/models") return send(200, { items: [CATALOG_MODEL] })
    const cat = /^\/catalog\/models\/(\d+)$/.exec(p)
    if (cat) {
      const known = CATALOG_VERSIONS.some((v) => v.ai_model_version_id === Number(cat[1]))
      return known
        ? send(200, { ...CATALOG_MODEL, overrides: {}, versions: CATALOG_VERSIONS, pairs: [], environment: null, environment_omitted: "missing" })
        : send(404, { error: { code: "registration.not_found", message: "모델이 없다" } })
    }
    if (p === "/catalog/datasets" || p === "/catalog/pairs") return send(200, { items: [] })
    if (p === "/model-versions/22/input-contract") return send(200, { ...SPEC, ai_model_version_id: 22 })
    if (p === "/model-versions/2/input-contract") return send(200, SPEC)
    if (p === "/model-versions/2") return send(200, VERSION)
    send(404, { error: { code: "http.404", message: "Not Found" } })
  })
  .listen(port, "127.0.0.1", () => console.log(`fake engine ${port}`))
