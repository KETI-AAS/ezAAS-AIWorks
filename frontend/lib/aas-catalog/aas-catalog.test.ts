import { describe, expect, it } from "vitest"

import { columnConcepts, parseDatasetAas } from "./dataset-aas"
import { buildAasGraph, graphToJson, hubAnchor, layoutGraph, uriKey } from "./graph"
import { aasLabel, groupByModelAas, parseDatasetAasSummary, platformVersionId, UNLINKED_HUB } from "./group"
import type { CatalogModel, CatalogPairLine } from "@/lib/registry/catalog-types"

const MODEL_AAS = "https://ezmodel-hub.re.kr/aas/EtchOptimizationAAS/1/0"

const prop = (idShort: string, value: unknown, semanticId?: string) => ({
  modelType: "Property",
  idShort,
  value,
  ...(semanticId ? { semanticId: { keys: [{ value: semanticId }] } } : {}),
})
const coll = (idShort: string, value: unknown[], semanticId?: string) => ({
  modelType: "SubmodelElementCollection",
  idShort,
  value,
  ...(semanticId ? { semanticId: { keys: [{ value: semanticId }] } } : {}),
})
const ref = (idShort: string, value: string) => ({
  modelType: "ReferenceElement",
  idShort,
  value: { type: "ModelReference", keys: [{ type: "AssetAdministrationShell", value }] },
})

// DatasetEngine catalog/aas.py 가 만드는 꼴을 줄인 것
const ENV = {
  assetAdministrationShells: [
    {
      id: "urn:ezaas:dataset:ard_1",
      idShort: "reg_1_ai_ready_1",
      description: [{ language: "ko", text: "학습용" }],
      derivedFrom: { keys: [{ value: MODEL_AAS }] },
    },
  ],
  submodels: [
    {
      idShort: "AIDatasetForManufacturing",
      submodelElements: [
        prop("Storage", "s3://ai-ready/reg-1/ard_1/data.csv"),
        coll("Labeled", [coll("Regression", [])]),
        coll("SizeInformation", [prop("CompleteSize", "8265"), prop("ColumnCount", "2")]),
        coll("MetaData", [
          prop("FileType", "CSV"),
          coll("AdditionalInformation", [prop("TargetVariable", "A1523"), prop("InputFeatures", "CU, C/V SPEED")]),
        ]),
        coll("Metrics", [prop("CUMetric", "Min=1, Max=2, Mean=1.5, Missing=0")]),
      ],
    },
    {
      idShort: "DataSchema",
      submodelElements: [
        coll("Columns", [
          coll(
            "CU",
            [
              prop("ColumnName", "CU"),
              prop("Role", "input"),
              prop("Concept", "copper concentration"),
              prop("Unit", null),
            ],
            "https://ezmodel-hub.re.kr/AIModelNameplateForManufacturing/Inputs/DimensionN/1/0",
          ),
          coll("A1523", [prop("ColumnName", "A1523"), prop("Role", "target"), prop("Concept", "etch rate")]),
          coll("X", [prop("ColumnName", "X"), prop("Role", "input")]),
        ]),
      ],
    },
    {
      idShort: "DataLineage",
      submodelElements: [
        coll("Layers", [
          coll("Legacy", [prop("Uri", "s3://legacy/up_1/original/"), prop("FileCount", 1), prop("TotalBytes", 2048)]),
          coll("Standard", [
            { modelType: "File", idShort: "Data", value: "s3://standard/reg-1/bld_1/data.csv" },
            prop("RecordCount", 8265),
          ]),
          coll("AIReady", [{ modelType: "File", idShort: "Data", value: "s3://ai-ready/reg-1/ard_1/data.csv" }]),
        ]),
        coll("MappingSpecification", [
          prop("SpecId", "spec_1"),
          prop("SpecVersion", "3"),
          coll("Decisions", [coll("CU", [prop("SourceColumn", "CU"), prop("Decision", "accept_recommendation")])]),
        ]),
        coll("TargetModel", [
          prop("PlatformModelId", "reg-1"),
          prop("ModelVersion", "1.0"),
          ref("ModelAAS", MODEL_AAS),
        ]),
        coll("Validation", [prop("Passed", true), prop("input_order", true), prop("data_types", false)]),
      ],
    },
  ],
}

describe("parseDatasetAas", () => {
  const v = parseDatasetAas(ENV)

  it("기본 정보 · 모델 AAS 참조를 읽는다", () => {
    expect(v.aasId).toBe("urn:ezaas:dataset:ard_1")
    expect(v.description).toBe("학습용")
    expect(v.derivedFrom).toBe(MODEL_AAS)
    expect(v.info.recordCount).toBe(8265)
    expect(v.info.inputFeatures).toEqual(["CU", "C/V SPEED"])
    expect(v.info.labelKind).toBe("Regression")
  })

  it("열마다 역할 · 뜻 · semanticId · 통계를 붙인다", () => {
    expect(v.columns.length).toBe(3)
    expect(v.columns[0].concept).toBe("copper concentration")
    expect(v.columns[0].unit).toBeNull()
    expect(v.columns[0].semanticId).toBe(
      "https://ezmodel-hub.re.kr/AIModelNameplateForManufacturing/Inputs/DimensionN/1/0",
    )
    expect(v.columns[0].metric).toBe("Min=1, Max=2, Mean=1.5, Missing=0")
  })

  it("이력 · 명세 · 대상 모델 · 검증을 읽는다", () => {
    expect(v.layers.legacy?.totalBytes).toBe(2048)
    expect(v.layers.standard?.uri).toBe("s3://standard/reg-1/bld_1/data.csv")
    expect(v.layers.aiReady?.recordCount).toBeNull()
    expect(v.spec?.specVersion).toBe("3")
    expect(v.spec?.decisions[0].decision).toBe("accept_recommendation")
    expect(v.targetModel?.modelAasId).toBe(MODEL_AAS)
    expect(v.validation?.passed).toBe(true)
    expect(v.validation?.checks).toEqual([
      { key: "input_order", ok: true },
      { key: "data_types", ok: false },
    ])
  })

  it("뜻이 없는 열은 열 의미에서 뺀다", () => {
    expect(columnConcepts(v).map((c) => c.concept)).toEqual(["copper concentration", "etch rate"])
  })

  it("꼴이 다른 입력에도 멈추지 않는다", () => {
    const e = parseDatasetAas(null)
    expect(e.columns).toEqual([])
    expect(e.spec).toBeNull()
    expect(e.targetModel).toBeNull()
  })
})

describe("aasLabel · platformVersionId · uriKey", () => {
  it("모델 AAS 식별자에서 이름 · 버전을 뽑는다", () => {
    expect(aasLabel(MODEL_AAS)).toEqual({ label: "EtchOptimizationAAS", version: "1.0" })
    expect(aasLabel("urn:aas:model:pcb").label).toBe("pcb")
    expect(aasLabel("").label).toBe("모델 AAS 로 묶이지 않음")
  })
  it("reg-N 만 버전 번호로 읽는다", () => {
    expect(platformVersionId("reg-12")).toBe(12)
    expect(platformVersionId("pcb")).toBeNull()
    expect(platformVersionId(null)).toBeNull()
  })
  it("저장 위치에서 업로드 · 빌드 번호를 뽑는다", () => {
    expect(uriKey("s3://legacy/up_89/original/")).toBe("up_89")
    expect(uriKey("s3://standard/reg-1/bld_1c/data.csv")).toBe("bld_1c")
  })
  it("묶음 앵커", () => {
    expect(hubAnchor(MODEL_AAS)).toBe("hub-etchoptimizationaas")
    expect(hubAnchor(UNLINKED_HUB)).toBe("hub-unlinked")
  })
})

const model = (id: number, name: string): CatalogModel =>
  ({
    ai_model_id: id,
    first_version_id: id * 10,
    name,
    latest_version: { ai_model_version_id: id * 10, version: "1.0", created_at: null },
  }) as unknown as CatalogModel
const pair = (cid: number, mid: number, did: number, aas: string | null): CatalogPairLine => ({
  aas_composition_id: cid,
  ai_model_id: mid,
  model_name: `m${mid}`,
  ai_dataset_id: did,
  dataset_name: `d${did}`,
  aas_identifier: aas,
  aas_version_label: null,
  created_at: null,
})
const summary = (id: string, modelAas: string | null) =>
  parseDatasetAasSummary({
    dataset_id: id,
    name: id,
    model_aas_id: modelAas,
    platform_model_id: "reg-10",
    record_count: "199",
    input_features: "CU, H2O2",
    source_uri: `s3://legacy/up_${id}/original/`,
    standard_uri: `s3://standard/reg-1/bld_${id}/data.csv`,
    created_at: `2026-12-1${id.length}T00:00:00Z`,
  })!

describe("parseDatasetAasSummary", () => {
  it("글로 온 행 수를 숫자로, 입력 열을 목록으로 바꾼다", () => {
    const s = summary("ard_1", MODEL_AAS)
    expect(s.recordCount).toBe(199)
    expect(s.inputFeatures).toEqual(["CU", "H2O2"])
  })
  it("번호가 없으면 버린다", () => {
    expect(parseDatasetAasSummary({ name: "x" })).toBeNull()
  })
})

describe("groupByModelAas", () => {
  const hubs = groupByModelAas({
    models: [
      {
        model: model(1, "etch"),
        versions: [
          { ai_model_version_id: 10, version: "1.0", created_at: null, metrics: {}, framework: null, algorithm: null },
          { ai_model_version_id: 11, version: "1.1", created_at: null, metrics: {}, framework: null, algorithm: null },
        ],
        lineage: [{ versionId: 11, trainRunId: 5, base: { versionId: 10, modelName: "etch" } }],
      },
      { model: model(2, "lonely") },
    ],
    pairs: [pair(7, 1, 3, MODEL_AAS)],
    datasets: [],
    datasetAas: [summary("ard_1", MODEL_AAS), summary("ard_22", null)],
  })

  it("학습 조합의 AAS 식별자와 데이터셋 AAS 의 모델 AAS 로 같은 묶음에 모은다", () => {
    expect(hubs.length).toBe(2)
    const h = hubs[0]
    expect(h.aasId).toBe(MODEL_AAS)
    expect(h.models.map((m) => m.name)).toEqual(["etch"])
    expect(h.pairs.map((p) => p.compositionId)).toEqual([7])
    expect(h.registeredDatasets.map((d) => d.aiDatasetId)).toEqual([3])
    expect(h.datasetAas.map((d) => d.datasetId)).toEqual(["ard_1"])
    expect(h.models[0].trained).toEqual([{ versionId: 11, trainRunId: 5, baseVersionId: 10 }])
  })

  it("묶이지 않은 모델 · 데이터셋 AAS 는 맨 뒤 묶음으로", () => {
    const u = hubs[1]
    expect(u.aasId).toBe(UNLINKED_HUB)
    expect(u.models.map((m) => m.name)).toEqual(["lonely"])
    expect(u.datasetAas.map((d) => d.datasetId)).toEqual(["ard_22"])
  })

  describe("buildAasGraph", () => {
    const catalog = {
      hubs,
      sources: { registry: { kind: "ok" as const }, dataset: { kind: "ok" as const } },
      conceptsByDataset: { ard_1: [{ column: "CU", concept: "Copper", role: "input", semanticId: null }] },
    }

    it("모델 AAS 를 가운데 두고 데이터 · 학습 조합 · 버전을 잇는다", () => {
      const g = buildAasGraph(catalog, { lineage: true, concepts: false, hub: MODEL_AAS })
      const kinds = g.edges.map((e) => `${e.source} ${e.kind} ${e.target}`)
      expect(kinds.includes(`ds:ard_1 preparedFor aas:${MODEL_AAS}`)).toBe(true)
      expect(
        kinds.includes(`src:s3://legacy/up_ard_1/original/ standardized std:s3://standard/reg-1/bld_ard_1/data.csv`),
      ).toBe(true)
      expect(kinds.includes(`aas:${MODEL_AAS} combines pair:7`)).toBe(true)
      expect(kinds.includes("pair:7 trainsOn rds:3")).toBe(true)
      expect(kinds.includes("pair:7 trainsModel mv:10")).toBe(true)
      expect(kinds.includes("mv:10 trainedInto mv:11")).toBe(true)
      // 다른 묶음은 빠진다
      expect(g.nodes.some((n) => n.id === "ds:ard_22")).toBe(false)
    })

    it("데이터 이력을 끄면 원천 · 표준 점이 없다", () => {
      const g = buildAasGraph(catalog, { lineage: false, concepts: false })
      expect(g.nodes.some((n) => n.kind === "source" || n.kind === "standard")).toBe(false)
    })

    it("열 의미를 켜면 데이터셋 → 뜻 → 모델 AAS 로 잇는다(같은 뜻은 한 점)", () => {
      const g = buildAasGraph(catalog, { lineage: false, concepts: true })
      expect(g.nodes.filter((n) => n.kind === "concept").map((n) => n.id)).toEqual(["cc:copper"])
      const kinds = g.edges.map((e) => `${e.source} ${e.kind} ${e.target}`)
      expect(kinds.includes("ds:ard_1 hasMeaning cc:copper")).toBe(true)
      expect(kinds.includes(`cc:copper meaningOf aas:${MODEL_AAS}`)).toBe(true)
    })

    it("모든 선의 양 끝은 있는 점이고, 자리가 모두 잡힌다", () => {
      const g = buildAasGraph(catalog, { lineage: true, concepts: true })
      const ids = new Set(g.nodes.map((n) => n.id))
      expect(g.edges.every((e) => ids.has(e.source) && ids.has(e.target))).toBe(true)
      const l = layoutGraph(g)
      expect(g.nodes.every((n) => l.pos[n.id] !== undefined)).toBe(true)
      expect(l.columns[0].label).toBe("원천 데이터")
    })

    it("내보내기 JSON 은 점 · 선마다 온톨로지 종류를 단다", () => {
      const j = graphToJson(buildAasGraph(catalog, { lineage: false, concepts: false, hub: MODEL_AAS }))
      expect(j.nodes.find((n) => n.id === `aas:${MODEL_AAS}`)?.type).toBe("aiworks:ModelAAS")
      expect(j.edges.find((e) => e.source === "pair:7" && e.target === "rds:3")?.type).toBe("aiworks:trainsOn")
    })
  })
})
