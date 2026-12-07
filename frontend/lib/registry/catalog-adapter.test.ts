// 순수 함수 시험. 못 보는 것: 화면에 실제로 어떻게 그려지는지(끝 시험 e2e/catalog-wire.spec.ts 가 본다).
import { expect, test } from "vitest"

import { metricText, NO_METRIC } from "@/lib/registry-data"

import { aasEnvironmentFor, datasetFromPairLine, taskOf, toAasEnvironment, toAssetPair, toAssetPairs, toDataset, toModel } from "./catalog-adapter"
import { datasetItem, modelItem, pairLine } from "./catalog-fixtures"
import { catalogDatasetId, catalogModelVersion, catalogPairId, datasetEntryId, isCatalogId, modelEntryId, pairEntryId } from "./catalog-ids"

test("번호: 진짜 줄 셋은 접두어로 갈리고 견본 줄 번호와 겹치지 않는다", () => {
  expect([modelEntryId(55), datasetEntryId(4), pairEntryId(49)]).toEqual(["reg-55", "regd-4", "regp-49"])
  expect([catalogModelVersion("reg-55"), catalogDatasetId("regd-4"), catalogPairId("regp-49")]).toEqual([55, 4, 49])
  expect(catalogModelVersion("regd-4")).toBeNull()
  for (const bad of ["reg-0", "reg-01", "reg-x", "reg-1/2", "car-exterior", "predictive-maintenance", "reg-", "regx-5"]) expect(isCatalogId(bad)).toBe(false)
  expect(isCatalogId("reg-5") && isCatalogId("regd-5") && isCatalogId("regp-5")).toBe(true)
})

test("작업 이름: 알려진 낱말만 9월 이름으로, 모르면 기타", () => {
  expect(["classification", "binary_classification", "Classification"].map(taskOf)).toEqual(["Classification", "Classification", "Classification"])
  expect([taskOf("regression"), taskOf("Regression"), taskOf(null), taskOf("clustering")]).toEqual(["Regression", "Regression", "기타", "기타"])
  expect([taskOf("object detection"), taskOf("anomaly detection"), taskOf("ocr"), taskOf("segmentation")]).toEqual([
    "Object Detection", "Anomaly Detection", "OCR", "Segmentation",
  ])
})

test("모델: 성능은 비율 → % 로, 없는 비율은 NaN(→ 수치 없음)이고 칸이 없으면 지어내지 않는다", () => {
  const m = toModel(modelItem())
  expect(m.id).toBe("reg-55")
  expect([m.accuracy, m.f1]).toEqual([99.2, 82.6])
  expect(Number.isNaN(m.precision) && Number.isNaN(m.recall)).toBe(true)
  expect(metricText(m, m.accuracy)).toBe("99.2%")
  expect(metricText(m, m.precision)).toBe(NO_METRIC)
  expect(m.datasetId).toBe("regd-4")
  expect(m.version).toBe("train-50")
  expect([m.application, m.mainFunction, m.expectedEffect, m.storagePath]).toEqual(["—", "—", "—", "—"])
  expect([m.hyperparameters, m.deployments, m.flow, m.relatedModelIds, m.supportedEnv]).toEqual([[], [], [], [], []])
  expect(m.metrics.find((x) => x.name === "roc_auc")?.value).toBe(98.9)
})

test("모델: 성능 값이 하나도 없으면 잰 값이 없다고 표시한다", () => {
  const m = toModel(modelItem({ metrics: {}, framework: null, latest_version: null, dataset: null, serving: null }))
  expect(m.metricsMeasured).toBe(false)
  expect(metricText(m, m.accuracy)).toBe(NO_METRIC)
  expect([m.framework, m.version, m.datasetId]).toEqual(["—", "—", ""])
  expect(m.versions).toEqual([])
})

test("모델 상세: 판 목록이 있으면 판마다 한 줄이고 날짜는 날짜만 보인다", () => {
  const detail = {
    ...modelItem(), environment: null,
    versions: [
      { ai_model_version_id: 61, version: "train-50", created_at: "2026-11-10T10:41:35+00:00", metrics: {}, framework: "CatBoost", algorithm: "CatBoostClassifier" },
      { ai_model_version_id: 55, version: "1.0", created_at: "2026-11-10T09:32:21+00:00", metrics: {}, framework: "CatBoost", algorithm: null },
    ],
    pairs: [],
  }
  expect(toModel(detail).versions).toEqual([
    { version: "train-50", date: "2026-11-10", author: "—", changes: "CatBoostClassifier" },
    { version: "1.0", date: "2026-11-10", author: "—", changes: "—" },
  ])
})

test("데이터셋: 건수 · 클래스 수는 진짜 값이고 분할 · 분포 · 품질 · 내려받기는 비운다", () => {
  const d = toDataset(datasetItem())
  expect(d.id).toBe("regd-4")
  expect([d.totalSamples, d.classCount, d.labeled, d.storage.fileType]).toEqual(["10,000", 2, true, "CSV"])
  expect([d.splitRatio, d.distribution, d.quality, d.columns]).toEqual([[0, 0, 0], [], [], []])
  expect([d.downloads, d.stars]).toEqual([0, 0])
  expect(d.traceability.contactPerson).toBe("담당")
  expect(d.traceability.additionalInfo).toBe("https://doi.org/x")
  const bare = toDataset(datasetItem({ records: null, version: null, file_format: null, labeled: null, label_classes: [], contact: {}, source: null }))
  expect([bare.totalSamples, bare.version, bare.storage.fileType, bare.labeled, bare.classCount]).toEqual(["—", "—", "—", false, 0])
})

test("짝: 성능 · 공개 범위는 모르면 가장 좁게 · 없는 수는 지어내지 않는다", () => {
  const p = toAssetPair(pairLine(), toModel(modelItem()), toDataset(datasetItem()), "ready")
  expect(p.id).toBe("regp-49")
  expect(p.title).toBe("AI4I 2020 → AI4I CatBoost")
  expect([p.access, p.downloadable, p.validation, p.downloads, p.stars]).toEqual(["Private", false, "Validated", 0, 0])
  expect(p.metric).toEqual({ label: "정확도", value: "0.992" })
  const none = toAssetPair(pairLine(), toModel(modelItem({ metrics: {}, serving: null })), toDataset(datasetItem()), null)
  expect([none.metric.value, none.validation]).toEqual([NO_METRIC, "Unvalidated"])
  expect(toAssetPair(pairLine(), toModel(modelItem()), toDataset(datasetItem()), "blocked").validation).toBe("Warnings")
  const reg = toAssetPair(pairLine(), toModel(modelItem({ metrics: { r2: 0.8037 } })), toDataset(datasetItem()), "ready")
  expect(reg.metric).toEqual({ label: "R²", value: "0.804" })
})

test("짝 목록: 모델이나 데이터셋 줄을 못 찾는 짝은 뺀다", () => {
  const out = toAssetPairs(
    [pairLine(), pairLine({ aas_composition_id: 50, ai_dataset_id: 99 }), pairLine({ aas_composition_id: 51, ai_model_id: 99 })],
    [modelItem()],
    [datasetItem()],
  )
  expect(out.map((p) => p.id)).toEqual(["regp-49"])
  expect(datasetFromPairLine(pairLine({ ai_dataset_id: 2, dataset_name: "(미정)" }))).toMatchObject({ ai_dataset_id: 2, name: "(미정)", records: null, label_classes: [] })
})

test("AAS: 환경 꼴이면 그대로 · 아니면 null · 모델 보기와 데이터셋 보기는 서브모델로 가른다", () => {
  expect(toAasEnvironment(null)).toBeNull()
  expect(toAasEnvironment([1])).toBeNull()
  const env = toAasEnvironment({
    assetAdministrationShells: [{ id: "s" }],
    submodels: [{ idShort: "AINAMEPLATE", id: "urn:x:nameplate" }, { idShort: "AIDataset", id: "urn:x:dataset:submodel:1" }],
  })!
  expect(env.conceptDescriptions).toEqual([])
  expect(aasEnvironmentFor("model", env)?.submodels?.map((s) => s.idShort)).toEqual(["AINAMEPLATE"])
  expect(aasEnvironmentFor("dataset", env)?.submodels?.map((s) => s.idShort)).toEqual(["AIDataset"])
  expect(aasEnvironmentFor("model", env)?.assetAdministrationShells).toEqual([{ id: "s" }])
  const only = toAasEnvironment({ submodels: [{ idShort: "AINAMEPLATE" }] })!
  expect(aasEnvironmentFor("dataset", only)).toBe(only) // 가를 수 없으면 전체
  expect(aasEnvironmentFor("model", null)).toBeNull()
})

test("데이터셋 이름이 「Null」 이면 화면 줄 이름은 「이름 없음(AAS 값 Null)」 — 짝 제목 · 미정 데이터셋 줄도 같다", () => {
  const d = toDataset(datasetItem({ name: "Null" }))
  expect(d.name).toBe("이름 없음(AAS 값 Null)")
  expect(toDataset(datasetItem({ name: "AI4I 2020" })).name).toBe("AI4I 2020")
  const p = toAssetPair(pairLine(), toModel(modelItem()), d, "ready")
  expect(p.title).toBe("이름 없음(AAS 값 Null) → AI4I CatBoost")
  expect(toDataset(datasetFromPairLine(pairLine({ dataset_name: "None" }))).name).toBe("이름 없음(AAS 값 None)")
})

test("목록 줄: 사람이 고친 도구가 있으면 그 값(상세와 같음), 뒤 버전이 자기 도구를 적었으면 그 값", () => {
  const overrides = { ai_framework: { source: "user", value: "catboost", aas_value: "scikit-learn 1.7", conflict: "ai_framework", actor: 43, at: "2026-12-07T09:00:00Z" } }
  expect(toModel(modelItem({ framework: "scikit-learn 1.7", overrides })).framework).toBe("CatBoost")
  expect(toModel(modelItem({ framework: "LightGBM", overrides })).framework).toBe("LightGBM")
  expect(toModel(modelItem({ framework: "scikit-learn 1.7" })).framework).toBe("scikit-learn 1.7")
})
