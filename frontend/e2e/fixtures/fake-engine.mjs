// 서버 쪽 계약 읽기만 받는 가짜 엔진. 추론 화면은 서버가 엔진에서 입력 명세를 읽어 그리므로(브라우저 응답 가로채기로는 바꿀 수 없다)
// 엔진 없이 화면을 시험할 때만 쓴다. 그 밖의 경로는 404. 브라우저가 부르는 답(서빙 상태 · 추론)은 시험이 page.route 로 흉내 낸다.
//   node e2e/fixtures/fake-engine.mjs 3158
//   DE_API_URL=http://127.0.0.1:3158 DE_BINDINGS='{"predictive-maintenance":{"versionId":2,"compositionId":3}}' next start -H 127.0.0.1 -p 3157
// 등록 서비스의 읽기(GET /model-registrations · /model-registrations/{판})도 같은 가짜가 받는다 — 등록 결과 주소 · 학습 시작 화면의 모델 목록이 서버에서 읽는다.
//   REGISTRY_MODEL_REGISTRY_URL=http://127.0.0.1:3158 (사람 스택의 8102 에 닿지 않게 반드시 준다)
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
    if (p === "/model-versions/2/input-contract") return send(200, SPEC)
    if (p === "/model-versions/2") return send(200, VERSION)
    send(404, { error: { code: "http.404", message: "Not Found" } })
  })
  .listen(port, "127.0.0.1", () => console.log(`fake engine ${port}`))
