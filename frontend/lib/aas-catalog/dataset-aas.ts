// 데이터셋 AAS(aas.json, AAS Environment)를 사람이 읽는 꼴로 바꾼다 — 순수 함수.
// DatasetEngine catalog/aas.py 가 만드는 세 묶음을 읽는다.
//   AIDatasetForManufacturing : 저장 위치 · 크기 · 파일 형식 · 입력 열 · 정답 열 · 열별 통계
//   DataSchema                : 열마다 역할 · 뜻(Concept) · 자료형 · 원천 열 · 모델 입력의 semanticId
//   DataLineage               : 원천 → 표준 → AI-Ready 위치, 열 맞추기 명세, 대상 모델(모델 AAS 참조), 검증 결과
// 꼴이 다르거나 빠진 칸은 null · 빈 목록으로 둔다(지어내지 않는다).
import type { DatasetColumnConcept } from "./types"

type Rec = Record<string, unknown>
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null)
const list = (v: unknown): Rec[] => (Array.isArray(v) ? v.map(rec).filter((x): x is Rec => x !== null) : [])

/** 요소의 첫 semanticId 값. */
export function semanticIdOf(el: Rec | null | undefined): string | null {
  const keys = list(rec(el?.semanticId)?.keys)
  const v = keys[0]?.value
  return typeof v === "string" && v ? v : null
}

/** 참조(ReferenceElement · derivedFrom)의 첫 키 값. */
export function referenceValue(v: unknown): string | null {
  const keys = list(rec(v)?.keys)
  const x = keys[0]?.value
  return typeof x === "string" && x ? x : null
}

/** 요소의 글 값. Property · File 은 value, MultiLanguageProperty 는 한국어 → 영어 → 첫 글. */
export function textOf(el: Rec | null | undefined): string | null {
  if (!el) return null
  const v = el.value
  if (typeof v === "string") return v.trim() === "" ? null : v
  if (typeof v === "number" || typeof v === "boolean") return String(v)
  if (Array.isArray(v) && el.modelType === "MultiLanguageProperty") {
    const items = list(v)
    const pick = items.find((i) => i.language === "ko") ?? items.find((i) => i.language === "en") ?? items[0]
    return typeof pick?.text === "string" && pick.text ? pick.text : null
  }
  return null
}

function numOf(el: Rec | null | undefined): number | null {
  const t = textOf(el)
  if (t === null) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

/** 묶음(SubmodelElementCollection) · 서브모델의 자식 목록. */
const children = (el: Rec | null | undefined): Rec[] => list(el?.value ?? el?.submodelElements)
const child = (els: Rec[], idShort: string): Rec | null => els.find((e) => e.idShort === idShort) ?? null
const childText = (els: Rec[], idShort: string) => textOf(child(els, idShort))

function submodel(env: Rec, idShort: string): Rec | null {
  return list(env.submodels).find((s) => s.idShort === idShort) ?? null
}

export type DatasetAasColumn = {
  key: string
  name: string
  role: string | null
  concept: string | null
  unit: string | null
  dataType: string | null
  sourceColumn: string | null
  unitConversion: string | null
  semanticId: string | null
  /** 열별 통계 글(예: Min=8.96, Max=12.85, Mean=9.9, Missing=0) */
  metric: string | null
}

export type DatasetAasDecision = {
  column: string
  sourceColumn: string | null
  decision: string | null
  decidedBy: string | null
  decidedAt: string | null
  mismatches: string | null
}

export type DatasetAasView = {
  aasId: string | null
  idShort: string | null
  description: string | null
  /** derivedFrom: 이 데이터셋 AAS 가 나온 모델 AAS */
  derivedFrom: string | null
  info: {
    storage: string | null
    version: string | null
    fileType: string | null
    recordCount: number | null
    columnCount: number | null
    targetVariable: string | null
    inputFeatures: string[]
    collectionPeriod: string | null
    createdAt: string | null
    labelKind: string | null
  }
  columns: DatasetAasColumn[]
  layers: {
    legacy: {
      uri: string | null
      convertedUri: string | null
      fileCount: number | null
      totalBytes: number | null
    } | null
    standard: { uri: string | null; recordCount: number | null } | null
    aiReady: { uri: string | null; recordCount: number | null } | null
  }
  spec: {
    specId: string | null
    specVersion: string | null
    parentSpecId: string | null
    decisions: DatasetAasDecision[]
  } | null
  targetModel: {
    platformModelId: string | null
    modelName: string | null
    modelVersion: string | null
    modelAasId: string | null
    nameplateSubmodelId: string | null
  } | null
  validation: {
    passed: boolean | null
    checks: { key: string; ok: boolean }[]
  } | null
  aasDocument: string | null
}

const splitList = (t: string | null): string[] =>
  t
    ? t
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : []

export function parseDatasetAas(raw: unknown): DatasetAasView {
  const env = rec(raw) ?? {}
  const shell = list(env.assetAdministrationShells)[0] ?? null
  const desc = list(shell?.description)
  const description =
    (desc.find((d) => d.language === "ko")?.text as string | undefined) ?? (desc[0]?.text as string | undefined) ?? null

  // AIDatasetForManufacturing
  const ds = children(submodel(env, "AIDatasetForManufacturing"))
  const size = children(child(ds, "SizeInformation"))
  const meta = children(child(ds, "MetaData"))
  const extra = children(child(meta, "AdditionalInformation"))
  const metrics = children(child(ds, "Metrics"))
  const labeled = children(child(ds, "Labeled"))

  // DataSchema
  const cols = children(child(children(submodel(env, "DataSchema")), "Columns"))
  const columns: DatasetAasColumn[] = cols.map((c) => {
    const f = children(c)
    const key = String(c.idShort ?? "")
    return {
      key,
      name: childText(f, "ColumnName") ?? key,
      role: childText(f, "Role"),
      concept: childText(f, "Concept"),
      unit: childText(f, "Unit"),
      dataType: childText(f, "DataType"),
      sourceColumn: childText(f, "SourceColumn"),
      unitConversion: childText(f, "UnitConversion"),
      semanticId: semanticIdOf(c),
      metric: childText(metrics, `${key}Metric`),
    }
  })

  // DataLineage
  const lin = children(submodel(env, "DataLineage"))
  const layersEl = children(child(lin, "Layers"))
  const legacyEl = child(layersEl, "Legacy")
  const standardEl = child(layersEl, "Standard")
  const aiReadyEl = child(layersEl, "AIReady")
  const lg = children(legacyEl)
  const st = children(standardEl)
  const ar = children(aiReadyEl)

  const specEl = child(lin, "MappingSpecification")
  const sp = children(specEl)
  const decisions: DatasetAasDecision[] = children(child(sp, "Decisions")).map((d) => {
    const f = children(d)
    return {
      column: String(d.idShort ?? ""),
      sourceColumn: childText(f, "SourceColumn"),
      decision: childText(f, "Decision"),
      decidedBy: childText(f, "DecidedBy"),
      decidedAt: childText(f, "DecidedAt"),
      mismatches: childText(f, "AcknowledgedMismatches"),
    }
  })

  const tmEl = child(lin, "TargetModel")
  const tm = children(tmEl)
  const valEl = child(lin, "Validation")
  const vl = children(valEl)
  const passedText = childText(vl, "Passed")

  return {
    aasId: typeof shell?.id === "string" ? shell.id : null,
    idShort: typeof shell?.idShort === "string" ? shell.idShort : null,
    description,
    derivedFrom: referenceValue(shell?.derivedFrom),
    info: {
      storage: childText(ds, "Storage"),
      version: childText(ds, "Version"),
      fileType: childText(meta, "FileType"),
      recordCount: numOf(child(size, "CompleteSize")),
      columnCount: numOf(child(size, "ColumnCount")),
      targetVariable: childText(extra, "TargetVariable"),
      inputFeatures: splitList(childText(extra, "InputFeatures")),
      collectionPeriod: childText(extra, "CollectionPeriod"),
      createdAt: childText(extra, "CreatedAt"),
      labelKind: labeled[0] ? String(labeled[0].idShort ?? "") || null : null,
    },
    columns,
    layers: {
      legacy: legacyEl
        ? {
            uri: childText(lg, "Uri"),
            convertedUri: childText(lg, "ConvertedUri"),
            fileCount: numOf(child(lg, "FileCount")),
            totalBytes: numOf(child(lg, "TotalBytes")),
          }
        : null,
      standard: standardEl
        ? {
            uri: childText(st, "Data"),
            recordCount: numOf(child(st, "RecordCount")),
          }
        : null,
      aiReady: aiReadyEl
        ? {
            uri: childText(ar, "Data"),
            recordCount: numOf(child(ar, "RecordCount")),
          }
        : null,
    },
    spec: specEl
      ? {
          specId: childText(sp, "SpecId"),
          specVersion: childText(sp, "SpecVersion"),
          parentSpecId: childText(sp, "ParentSpecId"),
          decisions,
        }
      : null,
    targetModel: tmEl
      ? {
          platformModelId: childText(tm, "PlatformModelId"),
          modelName: childText(tm, "ModelName"),
          modelVersion: childText(tm, "ModelVersion"),
          modelAasId: referenceValue(child(tm, "ModelAAS")?.value),
          nameplateSubmodelId: referenceValue(child(tm, "ModelNameplateSubmodel")?.value),
        }
      : null,
    validation: valEl
      ? {
          passed: passedText === null ? null : passedText === "true",
          checks: vl
            .filter((e) => e.idShort !== "Passed")
            .map((e) => ({
              key: String(e.idShort ?? ""),
              ok: textOf(e) === "true",
            })),
        }
      : null,
    aasDocument: textOf(child(lin, "AASDocument")),
  }
}

/** 관계 보기용: 뜻(Concept)이 적힌 열만. */
export function columnConcepts(view: DatasetAasView): DatasetColumnConcept[] {
  return view.columns.flatMap((c) =>
    c.concept
      ? [
          {
            column: c.name,
            concept: c.concept,
            role: c.role,
            semanticId: c.semanticId,
          },
        ]
      : [],
  )
}

/** 열 맞추기 결정 이름 → 화면 글. */
export const DECISION_LABEL: Record<string, string> = {
  accept_recommendation: "추천 그대로",
  select_candidate: "후보에서 고름",
  manual: "직접 지정",
  manual_mapping: "직접 지정",
  exclude: "쓰지 않음",
  skip: "쓰지 않음",
}

/** 열 역할 → 화면 글. */
export const ROLE_LABEL: Record<string, string> = {
  input: "입력",
  target: "정답",
  output: "정답",
  id: "식별",
  time: "시간",
}

/** 검증 항목 이름 → 화면 글. */
export const VALIDATION_LABEL: Record<string, string> = {
  source_columns_present: "원본 열 있음",
  unit_conversion_applied: "단위 변환",
  required_inputs_present: "필수 입력 있음",
  input_order: "입력 순서",
  data_types: "자료형",
  value_conditions: "값 조건",
  missing_ratio: "빈 값 비율",
  non_empty: "데이터 있음",
  requirement_consistency: "요구 조건 일치",
}
