// 시험 전용. 읽기 길 응답 한 줄씩(진짜 사본에서 본 꼴을 줄여 옮긴 것 — 값은 시험용). 운영 코드에서 부르지 않는다.
import type { CatalogDataset, CatalogModel, CatalogPairLine } from "./catalog-types"

export const modelItem = (over: Partial<CatalogModel> = {}): CatalogModel => ({
  ai_model_id: 47, first_version_id: 55, name: "AI4I CatBoost", task_type: "Classification", license: null, description: null, tags: [],
  created_at: "2026-11-10T09:32:21+00:00", version_count: 4,
  latest_version: { ai_model_version_id: 61, version: "train-50", created_at: "2026-11-10T10:41:35+00:00" },
  framework: "CatBoost", algorithm: "CatBoostClassifier(depth=6)", file_extension: ".cbm", program_language: "Python 3.12",
  metrics: { f1: 0.826, roc_auc: 0.989, accuracy: 0.992 }, input_features: ["Type", "Tool wear [min]"], output_notes: ["기계 고장 예측"],
  dataset: { ai_dataset_id: 4, name: "AI4I 2020" }, pair: { aas_composition_id: 49, aas_identifier: "urn:shell:1", aas_version_label: "1.0" },
  serving: { readiness_state: "ready", modality: "tabular", problem_type: null },
  ...over,
})

export const datasetItem = (over: Partial<CatalogDataset> = {}): CatalogDataset => ({
  ai_dataset_id: 4, name: "AI4I 2020", task_type: "classification", license: null, description: null, tags: [], created_at: "2026-11-10T09:31:00+00:00",
  product_aas_identifier: "urn:d", version_count: 1, pair_count: 5, version: { aid_version_id: 3, version: "1.0", created_at: "2026-11-10T09:31:59+00:00" },
  records: 10000, columns: 7, file_size_bytes: 293115, file_format: "csv", labeled: true, label_classes: ["0", "1"], target: "machine_failure",
  source: "https://doi.org/x", source_license: "CC BY 4.0", source_version: "1.0", attribution: null, contact: { NameOfContact: "담당" },
  ...over,
})

export const pairLine = (over: Partial<CatalogPairLine> = {}): CatalogPairLine => ({
  aas_composition_id: 49, ai_model_id: 47, model_name: "AI4I CatBoost", ai_dataset_id: 4, dataset_name: "AI4I 2020",
  aas_identifier: "urn:shell:1", aas_version_label: "1.0", created_at: "2026-11-10T09:40:00+00:00", ai_model_version_id: 55, ...over,
})
