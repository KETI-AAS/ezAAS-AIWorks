// 서버 쪽 계약 읽기만 받는 가짜 엔진. 추론 화면은 서버가 엔진에서 입력 명세를 읽어 그리므로(브라우저 응답 가로채기로는 바꿀 수 없다)
// 엔진 없이 화면을 시험할 때만 쓴다. 그 밖의 경로는 404. 브라우저가 부르는 답(서빙 상태 · 추론)은 시험이 page.route 로 흉내 낸다.
//   node e2e/fixtures/fake-engine.mjs 3158
//   DE_API_URL=http://127.0.0.1:3158 DE_BINDINGS='{"predictive-maintenance":{"versionId":2,"compositionId":3}}' next start -H 127.0.0.1 -p 3157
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

http
  .createServer((req, res) => {
    const send = (s, b) => {
      res.writeHead(s, { "content-type": "application/json" })
      res.end(JSON.stringify(b))
    }
    const p = (req.url ?? "").split("?")[0]
    if (p === "/model-versions/2/input-contract") return send(200, SPEC)
    if (p === "/model-versions/2") return send(200, VERSION)
    send(404, { error: { code: "http.404", message: "Not Found" } })
  })
  .listen(port, "127.0.0.1", () => console.log(`fake engine ${port}`))
