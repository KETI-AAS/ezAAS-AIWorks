// 서버 쪽 계약 읽기만 받는 가짜 엔진. 추론 화면은 서버가 엔진에서 입력 명세를 읽어 그리므로(브라우저 응답 가로채기로는 바꿀 수 없다)
// 엔진 없이 화면을 시험할 때만 쓴다. 그 밖의 경로는 404. 브라우저가 부르는 답(서빙 상태 · 추론)은 시험이 page.route 로 흉내 낸다.
//   node e2e/fixtures/fake-engine.mjs 3158
//   DE_API_URL=http://127.0.0.1:3158 DE_BINDINGS='{"predictive-maintenance":{"versionId":2,"compositionId":3}}' next start -H 127.0.0.1 -p 3157
// 등록 서비스의 읽기(GET /model-registrations · /model-registrations/{판})도 같은 가짜가 받는다 — 등록 결과 주소 · 학습 시작 화면의 모델 목록이 서버에서 읽는다.
//   REGISTRY_MODEL_REGISTRY_URL=http://127.0.0.1:3158 (사람 스택의 8102 에 닿지 않게 반드시 준다)
// 세 번째 인자 look 을 주면 학습 화면 모양 시험(train-v1-look.spec.ts)용으로 한글 이름 · 분류 모델(판 2 · 짝 3) · 회귀 모델(판 22 · 짝 33) 둘을 준다:
//   node e2e/fixtures/fake-engine.mjs 3158 look
// 세 번째 인자 regress 를 주면 추론 화면 시험(inference-steps · inference-regression · wire-jobs-screens)용으로 판 둘을 더 준다 — 이름 · 칸 이름은 지어낸 한글이다:
//   회귀 판(판 23 · 짝 34, `/models/reg-23/deploy`) · 분류 판정 판(판 24 · 짝 35, `/models/reg-24/deploy`, 문제 종류 binary_classification).
//   node e2e/fixtures/fake-engine.mjs 3177 regress
// 세 번째 인자 trainds 를 주면 등록 행에 training_dataset(0245)을 싣는다 — 판 2 = linked(AI-Ready 번호 91) · 판 22 = column_mismatch(데이터셋에 없는 target_value · 모델에 없는 LOT_ID) · 판 23(짝 34) = not_linked(target_unknown).
//   node e2e/fixtures/fake-engine.mjs 3158 trainds
// 읽기 길(GET /catalog/models · /catalog/models/{판})도 받는다 — 모델 11 하나에 버전 둘(첫 버전 2 · 둘째 버전 22) + 학습 1단계 카드용 둘째 줄(목록에만). 어느 판 번호로 읽어도 같은 모델의 상세다(실제 서비스와 같다).
import http from "node:http"

import { trainOutput } from "./fake-train-output.mjs"

const port = Number(process.argv[2] ?? 3158)
// 세 번째 인자 list 는 목록 세 화면 모양 시험(browse-v1-look.spec.ts)용: look 의 모델 둘 + 데이터셋 둘 · 짝 둘(일부 칸은 일부러 비움).
const LIST = process.argv[3] === "list"
const LOOK = process.argv[3] === "look" || LIST
const REGRESS = process.argv[3] === "regress"
const TRAINDS = process.argv[3] === "trainds"
// 회귀 판(판 23): 입력 다섯(단위 없음 · 학습 범위 있음) · 출력 `load_ratio` 하나(정답 열 이름과 같다) · 줄마다 객체.
const REGRESS_SPEC = {
  ai_model_version_id: 23,
  prepared: true,
  modality: "tabular",
  problem_type: "regression",
  features: ["회전수", "공급 전류", "냉각수 온도", "진동 속도", "가동 시간"].map((name) => ({ name, dtype: "float", is_required: true, train_min: 0, train_max: 100000 })),
  output_contract: { element: "object", outputs: [{ name: "load_ratio", meaning: "설비 부하율 예측값", is_target: true }] },
  provenance: "real",
}
// 분류 판정 판(판 24): 판 2 와 같은 명세에 문제 종류만 binary_classification — 한 줄 결과는 걸음 ③ 의 「최종 판정」 이다.
const SPEC = {
  ai_model_version_id: 2,
  prepared: true,
  modality: "tabular",
  problem_type: "classification",
  features: [{ name: "Air temperature [K]", dtype: "float", is_required: true }],
  output_contract: { element: "number", outputs: [{ name: "Machine failure" }] },
  provenance: "real",
}
const CLASS_SPEC = { ...SPEC, ai_model_version_id: 24, problem_type: "binary_classification" }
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
const REGISTRATIONS = LOOK
  ? [
      { ...row(2, 3, "설비 고장 분류 모델"), task_type: "Classification", dataset: { ...dataset, name: "설비 고장 기록" } },
      { ...row(22, 33, "설비 전력 회귀 모델"), ai_model_id: 12, task_type: "Regression", dataset: { ...dataset, ai_dataset_id: 6, name: "설비 전력 기록" } },
    ]
  : [
      { ...row(2, 3, "e2e 학습 모델"), ...(TRAINDS ? { training_dataset: { state: "linked", ai_ready_dataset_id: 91 } } : {}) },
      { ...row(22, 33, "e2e 등록 모델"), ...(TRAINDS ? { training_dataset: { state: "column_mismatch", missing: ["target_value"], extra: ["LOT_ID"] } } : {}) },
      ...(TRAINDS ? [{ ...row(23, 34, "e2e 이어지지 않은 모델"), training_dataset: { state: "not_linked", reason: "target_unknown" } }] : []),
      ...(REGRESS
        ? [
            { ...row(23, 34, "설비 부하율 회귀 모델"), ai_model_id: 13, task_type: "Regression", dataset: { ...dataset, ai_dataset_id: 7, name: "설비 부하 기록" } },
            { ...row(24, 35, "설비 이상 판정 모델"), ai_model_id: 14, dataset: { ...dataset, ai_dataset_id: 8, name: "설비 이상 기록" } },
          ]
        : []),
    ]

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
  // 학습 1단계 카드가 등록 행(판 22 · 짝 33)과 이어지게 짝을 둔다.
  pair: { aas_composition_id: 33, aas_identifier: null, aas_version_label: "1.0" },
  serving: null,
}
// 학습 1단계에 첫 버전(판 2 · 짝 3)의 카드가 있게 둘째 모델 줄을 목록에만 더한다(상세 길은 모델 11 하나).
const CATALOG_MODEL_B = {
  ...CATALOG_MODEL,
  ai_model_id: 12,
  first_version_id: 3,
  name: "e2e 학습 모델 카드",
  version_count: 1,
  latest_version: { ai_model_version_id: 3, version: "1.0", created_at: "2026-11-26T01:00:00Z" },
  pair: { aas_composition_id: 3, aas_identifier: null, aas_version_label: "1.0" },
}
// look 판: 학습 1단계 카드가 영어 없이 보이게 한글 이름 · 분류와 회귀 둘(카드의 영어는 공통 부품 TaskBadge 의 문제 종류뿐).
const LOOK_MODELS = [
  {
    ...CATALOG_MODEL,
    name: "설비 고장 분류 모델",
    task_type: "Classification",
    description: "센서 값으로 설비가 고장 나는지 맞힙니다. 표 형식 데이터를 씁니다.",
    tags: ["설비", "분류"],
    version_count: 1,
    latest_version: { ai_model_version_id: 2, version: "1.0", created_at: "2026-11-26T01:00:00Z" },
    framework: "CatBoost",
    algorithm: "catboost",
    dataset: { ai_dataset_id: 5, name: "설비 고장 기록" },
    pair: { aas_composition_id: 3, aas_identifier: null, aas_version_label: "1.0" },
  },
  {
    ...CATALOG_MODEL,
    ai_model_id: 12,
    first_version_id: 22,
    name: "설비 전력 회귀 모델",
    task_type: "Regression",
    description: "센서 값으로 설비가 쓰는 전력을 숫자로 맞힙니다. 표 형식 데이터를 씁니다.",
    tags: ["설비", "회귀"],
    version_count: 1,
    latest_version: { ai_model_version_id: 22, version: "1.0", created_at: "2026-11-26T02:00:00Z" },
    framework: "CatBoost",
    algorithm: "catboost",
    dataset: { ai_dataset_id: 6, name: "설비 전력 기록" },
    pair: { aas_composition_id: 33, aas_identifier: null, aas_version_label: "1.0" },
  },
]
// list 판: 분류 모델은 정확도가 있고, 회귀 모델은 정확도가 없다(rmse 만). 둘째 데이터셋은 행 수가 없다.
const LIST_MODELS = LOOK_MODELS.map((m, i) => ({
  ...m,
  metrics: i === 0 ? { accuracy: 0.975 } : { rmse: 0.42 },
  serving: { readiness_state: "ready", modality: "tabular", problem_type: null },
}))
const catalogDataset = (id, name, task, records) => ({
  ai_dataset_id: id, name, task_type: task, license: null, description: "설비에서 모은 표 형식 기록입니다.", tags: ["설비"], created_at: "2026-11-26T00:00:00Z",
  product_aas_identifier: null, version_count: 1, pair_count: 1, version: { aid_version_id: id + 3, version: "1.0", created_at: "2026-11-26T00:00:00Z" },
  records, columns: null, file_size_bytes: null, file_format: "csv", labeled: true, label_classes: [], target: null,
  source: null, source_license: null, source_version: null, attribution: null, contact: {},
})
const LIST_DATASETS = [catalogDataset(5, "설비 고장 기록", "classification", 10000), catalogDataset(6, "설비 전력 기록", "regression", null)]
const catalogPair = (id, m, d) => ({
  aas_composition_id: id, ai_model_id: m.ai_model_id, model_name: m.name, ai_dataset_id: d.ai_dataset_id, dataset_name: d.name,
  aas_identifier: null, aas_version_label: "1.0", created_at: "2026-11-26T01:00:00Z",
  ai_model_version_id: m.latest_version.ai_model_version_id,
})
const LIST_PAIRS = [catalogPair(33, LIST_MODELS[1], LIST_DATASETS[1]), catalogPair(3, LIST_MODELS[0], LIST_DATASETS[0])]
const READY_VERSION = { ...VERSION, prepare: { job_id: 1, status: "succeeded", error: null, provenance: "real", scan_verdict: "clean" } }

const CATALOG_VERSIONS = [
  { ai_model_version_id: 22, version: "train-9", created_at: "2026-11-26T02:00:00Z", metrics: {}, framework: null, algorithm: null },
  { ai_model_version_id: 2, version: "1.0", created_at: "2026-11-26T01:00:00Z", metrics: {}, framework: null, algorithm: null },
]

// 찾기 대역: 진짜 서비스처럼 이름 · 태그에 q 가 든 줄만(진짜 SQL 은 서비스 통합 시험이 본다).
const find = (rows, q) => (q ? rows.filter((r) => [r.name, ...r.tags].some((t) => t.toLowerCase().includes(q.toLowerCase()))) : rows)
// 줄 수는 목록 길이와 일부러 다르게 둔다 — 타일이 목록을 세지 않고 줄 수 길을 읽는지 보이게.
const COUNTS = LIST ? { models: 1234, datasets: 7, pairs: 3 } : { models: 2, datasets: 0, pairs: 0 }

http
  .createServer((req, res) => {
    const send = (s, b) => {
      res.writeHead(s, { "content-type": "application/json" })
      res.end(JSON.stringify(b))
    }
    if (trainOutput(req, res, send)) return // 학습 잡 61 ~ 63 의 출력 줄(fake-train-output.mjs)
    const p = (req.url ?? "").split("?")[0]
    if (p === "/model-registrations") return send(200, { items: REGISTRATIONS })
    const reg = /^\/model-registrations\/(\d+)$/.exec(p)
    if (reg) {
      const hit = REGISTRATIONS.find((r) => r.ai_model_version_id === Number(reg[1]))
      return hit ? send(200, hit) : send(404, { error: { code: "registration.not_found", message: "등록된 모델 판이 없다" } })
    }
    const q = new URL(req.url ?? "/", "http://fake").searchParams.get("q")
    if (p === "/catalog/counts") return send(200, COUNTS)
    if (p === "/catalog/models") return send(200, { items: find(LIST ? LIST_MODELS : LOOK ? LOOK_MODELS : [CATALOG_MODEL, CATALOG_MODEL_B], q) })
    const cat = /^\/catalog\/models\/(\d+)$/.exec(p)
    if (cat && REGRESS && cat[1] === "23") {
      // 회귀 판 23: 추론 화면 머리의 「프레임워크 · 알고리즘」 줄 시험용 값(지어낸 값)
      return send(200, { ...CATALOG_MODEL, framework: "scikit-learn", algorithm: "RandomForestRegressor", overrides: {}, versions: [], pairs: [], environment: null, environment_omitted: "missing" })
    }
    if (cat) {
      const known = CATALOG_VERSIONS.some((v) => v.ai_model_version_id === Number(cat[1]))
      return known
        ? send(200, { ...CATALOG_MODEL, overrides: {}, versions: CATALOG_VERSIONS, pairs: [], environment: null, environment_omitted: "missing" })
        : send(404, { error: { code: "registration.not_found", message: "모델이 없다" } })
    }
    if (p === "/catalog/datasets") return send(200, { items: find(LIST ? LIST_DATASETS : [], q) })
    if (p === "/catalog/pairs") return send(200, { items: LIST ? LIST_PAIRS : [] })
    if (LIST && /^\/model-versions\/(2|22)$/.test(p)) return send(200, { ...READY_VERSION, ai_model_version_id: Number(p.split("/").pop()) })
    if (REGRESS && p === "/model-versions/23/input-contract") return send(200, REGRESS_SPEC)
    if (REGRESS && p === "/model-versions/24/input-contract") return send(200, CLASS_SPEC)
    if (p === "/model-versions/22/input-contract") return send(200, { ...SPEC, ai_model_version_id: 22 })
    if (p === "/model-versions/2/input-contract") return send(200, SPEC)
    if (p === "/model-versions/2") return send(200, VERSION)
    send(404, { error: { code: "http.404", message: "Not Found" } })
  })
  .listen(port, "127.0.0.1", () => console.log(`fake engine ${port}`))
