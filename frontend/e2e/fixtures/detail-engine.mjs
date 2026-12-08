// 상세 세 화면 시험 전용 가짜 서버(등록 서비스 읽기 길 + 엔진 입력 계약을 한 자리에서). 값은 지어낸 것이다.
//   node e2e/fixtures/detail-engine.mjs 3187
// 모델 71 = 회귀 · 도구를 사람이 고침 · 명판 지표 · 입력 다섯 칸 / 모델 55 = 분류 · 잰 지표 / 모델 80 = 준비 전(입력 계약 없음).
// 파일 내려받기(0221): 모델 71 = 모델 · 데이터셋 파일 둘 / 모델 55 = 모델 파일만(12-07 앞 등록 꼴) / 그 밖 = 파일 정보 없음(옛 응답처럼 files 칸이 없다).
// 모델 61 = 판정 risk(도구 · 확장자 엇갈림 · 입력 칸 이름 빠짐) · 긴 데이터셋 이름(홈 좁은 폭) / 모델 62 = 올리기 검사 진행 중.
import http from "node:http"

const port = Number(process.argv[2] ?? 3187)
const at = "2026-12-04T11:00:00Z"
const feature = (name) => ({ name, dtype: "float", unit: null, is_required: true })

const model = (id, over) => ({
  ai_model_id: id, first_version_id: id, name: `견본 모델 ${id}`, task_type: "Regression", license: null, description: null, tags: [], created_at: at,
  version_count: 1, latest_version: { ai_model_version_id: id, version: "1.0", created_at: at },
  framework: "scikit-learn 1.7", algorithm: null, file_extension: ".cbm", program_language: "Python 3.12",
  metrics: {}, metrics_source: null, input_features: [], output_notes: ["Y1: 두께"], input_notes: ["첫째 설명", "둘째 설명"],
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
  55: model(55, { name: "고장 분류 견본", task_type: "Classification", framework: "CatBoost", metrics: { accuracy: 0.991, roc_auc: 0.9799 }, visibility: "private",
    // 55 는 학습이 만든 판 — 계보 한 줄 견본(0233)
    lineage: [{ ai_model_version_id: 55, train_run_id: 60, base: { ai_model_version_id: 71, model_name: "두께 회귀 견본" }, ai_ready_dataset_id: 9, dataset_name: "두께 학습용 자료", trained_by: 43 }],
    serving: { readiness_state: "ready", modality: "tabular", problem_type: "classification" } }),
  80: model(80, { name: "준비 전 견본", framework: null, serving: null }),
  61: model(61, {
    name: "엇갈림 견본",
    dataset: { ai_dataset_id: 9, name: "좁은 화면에서 카드 밖으로 밀리지 않아야 하는 아주 긴 이름의 두께 회귀 견본 데이터셋 이천이십육년 십이월" },
    serving: { readiness_state: "risk", modality: "tabular", problem_type: "regression" },
  }),
  62: model(62, { name: "검사 중 견본", serving: null }),
}
// 엔진 올리기 판정(GET /model-versions/{id}). 61 의 칸 키 · 값 꼴은 엔진 prep 이 내는 그대로다.
const prepared = (id, status) => ({ job_id: id, status, error: null, provenance: "real", scan_verdict: "clean" })
const RISK = {
  state: "risk",
  missing: [{ what: "input_names", fill: "screen" }],
  conflicts: {
    ai_framework: { aas: "scikit-learn 1.7", file: "catboost", chosen: "file", override: "onnx" },
    input_order: { positions: [0, 1], placed: ["X1", "RATIO_2"], candidates: [["RATIO_2"], ["X1"]] },
    file_extension: { aas: ".pkl", file: ".cbm", chosen: "file" },
  },
}
const versionStatus = (id) => {
  const base = { ai_model_version_id: id, prepare: null, serving: null, readiness: { state: "ready", missing: null, conflicts: null }, review: null }
  if (id === 61) return { ...base, prepare: prepared(61, "succeeded"), readiness: RISK }
  if (id === 62) return { ...base, prepare: prepared(62, "running"), readiness: null }
  // 71 = 도구를 고친 뒤 올리기 검사가 다시 끝난 판(판정 = 추론 가능) — 어긋남 자리는 접힌 한 줄이 된다(0243)
  if (id === 71) return { ...base, prepare: prepared(71, "succeeded") }
  return id === 80 ? { ...base, readiness: null } : base
}
// 61 · 62 만 등록 행을 서비스 꼴 그대로(dataset 객체) 준다 — 그래야 화면이 엔진 판에 이어 까닭 줄 · 등록 결과를 그린다.
const engineRow = (id) => ({
  ...registration(id),
  aas_version_label: "1.0",
  dataset: { ai_dataset_id: 9, name: "두께 견본 데이터셋", product_aas_identifier: "urn:test:dataset", undecided: false, current_aid_version_id: 8, current_version: "1.0" },
  hub_attachment_names: ["tmp-ann.xlsx"], // 담은 첨부 이름(0258) — 등록 결과의 「담은 첨부」 줄
})

const SHA_MODEL = "ab".repeat(32)
const SHA_DATASET = "cd".repeat(32)
const FILES = {
  71: {
    model: { name: "thickness-model.zip", size_bytes: 5242880, sha256: SHA_MODEL },
    dataset: { name: "두께 학습 데이터.csv", size_bytes: 1234567, sha256: SHA_DATASET, format: "csv" },
  },
  55: { model: { name: "fault-model.zip", size_bytes: 20480, sha256: SHA_MODEL }, dataset: null },
}
// 서비스처럼 파일을 흘려 보낸다(머리글 넷). 55 의 데이터셋은 파일이 없어 404 registration.no_dataset_file.
const download = (id, kind, res) => {
  const f = FILES[id]?.[kind]
  if (!f) {
    res.writeHead(404, { "content-type": "application/json" })
    return res.end(JSON.stringify({ error: { code: id in FILES ? "registration.no_dataset_file" : "registration.not_found", message: "파일이 없습니다", retryable: false } }))
  }
  const body = kind === "model" ? "MODEL-BYTES" : "a,b\n1,2\n"
  res.writeHead(200, {
    "content-type": kind === "model" ? "application/zip" : "text/csv",
    "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    "content-length": Buffer.byteLength(body),
    "x-content-sha256": f.sha256,
    "set-cookie": "leak=1", // 중계가 넘기지 않아야 한다
  })
  res.end(body)
}

const pairLine = (m) => ({
  aas_composition_id: m.ai_model_id, ai_model_id: m.ai_model_id, model_name: m.name, ai_dataset_id: 9, dataset_name: "두께 견본 데이터셋",
  aas_identifier: m.pair.aas_identifier, aas_version_label: "1.0", created_at: at,
})
const detail = (m) => ({
  overrides: {}, ...m,
  versions: [{ ai_model_version_id: m.ai_model_id, version: "1.0", created_at: at, metrics: m.metrics, framework: m.framework, algorithm: null, ...(FILES[m.ai_model_id] ? { files: FILES[m.ai_model_id] } : {}) }],
  pairs: [pairLine(m)], environment: null, environment_omitted: "missing",
})
const DATASET = {
  ai_dataset_id: 9, name: "두께 견본 데이터셋", task_type: "regression", license: null, description: null, tags: [], created_at: at,
  product_aas_identifier: "urn:test:dataset", version_count: 1, pair_count: 1, version: { aid_version_id: 8, version: "1.0", created_at: at },
  records: null, columns: null, file_size_bytes: null, file_format: null, labeled: true, label_classes: [], target: null, split_ratio: "60:30:10",
  source: null, source_license: null, source_version: null, attribution: null, contact: {},
}
// 등록 뒤 데이터셋 글(0201): 화면이 따로 보낸 개요 · 키워드 · 공개 범위를 서비스처럼 데이터셋 상세에 싣는다. 보내기 전에는 비어 있다.
let datasetCard = null
const datasetBody = () => ({
  ...datasetDetail,
  description: datasetCard?.summary ?? null,
  tags: datasetCard?.keywords ?? [],
  visibility: datasetCard?.visibility ?? null,
})
// 올라온 데이터셋 파일과 그 파일에서 읽은 요약(0234)
const STORED = {
  // 주석 파일 줄(0258): 담긴 xlsx · 71 판에서 받는다
  annotation_file: { name: "tmp-ann.xlsx", format: "xlsx", size_bytes: 2048, issue: null, download_version_id: 71 },
  stored_file: { name: "두께 학습 데이터.csv", size_bytes: 1234567, format: "csv", uri: `s3://aas-datasets/sha256/${"b".repeat(64)}`, uploaded_at: at },
  dataset_file: { format: "csv", size_bytes: 1234567, status: "read", rows: 4321, columns: 6, column_names: ["X1", "RATIO_2", "MIX3", "IN/OUT GAP", "AMBIENT_TEMP", "Y1"], column_types: ["number", "number", "number", "number", "number", "number"], files: null },
}
const datasetDetail = { ...DATASET, ...STORED, versions: [{ aid_version_id: 8, version: "1.0", created_at: at, records: null, columns: null, file_name: "두께 학습 데이터.csv", file_size_bytes: 1234567, file_rows: 4321 }], pairs: [pairLine(MODELS[71]), pairLine(MODELS[55])], environment: null, environment_omitted: "missing" }

const spec = (id) => ({
  ai_model_version_id: id, prepared: true, modality: "tabular", problem_type: "regression",
  // 55 는 일곱 칸 — 짝 상세의 「다섯 줄 + 모두 보기」 견본(0233)
  features: ["X1", "RATIO_2", "MIX3", "IN/OUT GAP", "AMBIENT_TEMP", ...(id === 55 ? ["sap_unwind_tension", "a_very_long_feature_name_that_has_to_be_cut_with_an_ellipsis"] : [])].map(feature),
  output_contract: { element: "object", outputs: [{ name: "Y1", meaning: "두께", size: 1 }] },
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
    // 등록이 끝난 뒤 데이터셋 글 저장(0201). 값 검사 · 주인 확인 · DB 는 서비스 pytest 가 본다.
    if ((m = /^\/model-registrations\/(\d+)\/dataset-card$/.exec(p)) && req.method === "POST") {
      let raw = ""
      req.on("data", (c) => (raw += c))
      return req.on("end", () => {
        datasetCard = JSON.parse(raw || "{}")
        send(200, { ai_model_version_id: Number(m[1]), ai_dataset_id: 9, status: "written" })
      })
    }
    if ((m = /^\/model-registrations\/(\d+)\/files\/(model|dataset)$/.exec(p)) && req.method === "GET") return download(Number(m[1]), m[2], res)
    if (p === "/model-registrations/71/files/annotation" && req.method === "GET") {
      res.writeHead(200, {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "x-content-type-options": "nosniff",
        "content-disposition": "attachment; filename=\"tmp-ann.xlsx\"; filename*=UTF-8''tmp-ann.xlsx", "content-length": "9",
      })
      return res.end("PK-BYTES!")
    }
    if (p === "/catalog/counts") return send(200, { models: Object.keys(MODELS).length, datasets: 1, pairs: Object.keys(MODELS).length })
    if (p === "/catalog/models") return send(200, { items: Object.values(MODELS) })
    if (p === "/catalog/datasets") return send(200, { items: [DATASET] })
    if (p === "/catalog/pairs") return send(200, { items: Object.values(MODELS).map(pairLine) })
    if ((m = /^\/catalog\/models\/(\d+)$/.exec(p))) return MODELS[m[1]] ? send(200, detail(MODELS[m[1]])) : notFound()
    if (p === "/catalog/datasets/9") return send(200, datasetBody())
    if ((m = /^\/catalog\/pairs\/(\d+)$/.exec(p))) {
      const hit = MODELS[m[1]]
      if (!hit) return notFound()
      const { environment, environment_omitted, ...inner } = detail(hit)
      const { environment: _e, environment_omitted: _o, ...ds } = datasetBody()
      return send(200, { ...pairLine(hit), environment, environment_omitted, model: inner, dataset: ds })
    }
    if (p === "/model-registrations") return send(200, { items: [] })
    if ((m = /^\/model-registrations\/(\d+)$/.exec(p))) {
      const id = Number(m[1])
      return MODELS[id] ? send(200, id === 61 || id === 62 ? engineRow(id) : registration(id)) : notFound()
    }
    if (p === "/prep-jobs/61") return send(200, { job_id: 61, status: "succeeded", error: null, provenance: "real" })
    if (p === "/model-registrations/61/train-contract" && req.method === "POST") {
      req.resume()
      return req.on("end", () => send(200, { ai_model_version_id: 61, status: "not_judged", notice: null }))
    }
    if ((m = /^\/model-versions\/(\d+)\/input-contract$/.exec(p))) {
      const id = Number(m[1])
      return send(200, [61, 62, 80].includes(id) ? { ai_model_version_id: id, prepared: false, modality: null, problem_type: null, provenance: null } : spec(id))
    }
    if ((m = /^\/model-versions\/(\d+)$/.exec(p))) {
      return send(200, versionStatus(Number(m[1])))
    }
    send(404, { error: { code: "http.404", message: "Not Found" } })
  })
  .listen(port, "127.0.0.1", () => console.log(`detail fake engine ${port}`))
