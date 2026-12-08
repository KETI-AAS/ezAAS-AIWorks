/**
 * Builds the logical AAS tree used by the legacy AAS viewer:
 * AAS references are resolved to top-level Submodels and structural
 * SubmodelElements are recursively exposed through `children`.
 */

import type {
  AasEnvironment,
  AasNodeType,
  AasReference,
  AssetAdministrationShell,
  ConceptDescription,
  LangString,
  Submodel,
  SubmodelElement,
  TreeNode,
} from "./aas-types"

let uid = 0
function nextId(prefix: string): string {
  uid += 1
  return `${prefix}-${uid}`
}

/** 여러 말 값에서 하나: ko → en → 글이 있는 첫 값(서비스 aas_values.py 와 같은 순서). 목록 꼴이 아니면 없음. */
function pickText(list: unknown): LangString | undefined {
  if (!Array.isArray(list)) return undefined
  const filled = (list as (LangString | null)[]).filter((item): item is LangString => typeof item?.text === "string" && item.text.trim() !== "")
  return filled.find((item) => item.language === "ko") ?? filled.find((item) => item.language === "en") ?? filled[0]
}

const described = (description?: LangString[]): { description?: string; language?: string } => {
  const picked = pickText(description)
  return { description: picked?.text, language: picked?.language }
}

function referenceValue(reference?: AasReference): string | undefined {
  return reference?.keys?.[0]?.value
}

function modelTypeOf(value: Record<string, unknown>): AasNodeType {
  const type = typeof value.modelType === "string" ? value.modelType : "Property"
  const supported: AasNodeType[] = [
    "Submodel",
    "SubmodelElementCollection",
    "SubmodelElementList",
    "Property",
    "MultiLanguageProperty",
    "File",
    "Blob",
    "Range",
    "ReferenceElement",
    "RelationshipElement",
    "Entity",
    "Operation",
  ]
  return supported.includes(type as AasNodeType)
    ? (type as AasNodeType)
    : "Property"
}

function scalarValue(value: unknown): string | undefined {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value)
  }
  return undefined
}

/** 트리 · 속성판에 보일 값 한 줄. 여러 말 값 · 참조 · 범위는 글이 아닌 꼴이라 따로 읽는다. 없으면 undefined. */
function displayValue(raw: Record<string, unknown>): string | undefined {
  if (raw.modelType === "MultiLanguageProperty") return pickText(raw.value)?.text
  if (raw.modelType === "ReferenceElement") {
    const keys = (raw.value as AasReference | undefined)?.keys
    return keys?.map((key) => key.value).filter(Boolean).join(" / ") || undefined
  }
  if (raw.modelType === "Range") {
    const [min, max] = [scalarValue(raw.min), scalarValue(raw.max)]
    return min || max ? `${min ?? ""} ~ ${max ?? ""}`.trim() : undefined
  }
  return scalarValue(raw.value)
}

function linkedConceptDescription(
  semanticId: AasReference | undefined,
  conceptDescriptions: ConceptDescription[],
): ConceptDescription | undefined {
  const key = semanticId?.keys?.[0]
  if (key?.type !== "ConceptDescription") return undefined
  return conceptDescriptions.find((item) => item.id === key.value)
}

/** Equivalent to the legacy parsingSub function, adapted to TreeNode. */
function mapSubmodelNode(
  obj: Submodel | SubmodelElement,
  valuePath: string,
  conceptDescriptions: ConceptDescription[],
): TreeNode {
  const raw = obj as Record<string, unknown>
  const modelType = typeof obj.modelType === "string" ? obj.modelType : "Property"
  // 「id」 칸은 규격의 id 만. semanticId 는 속성판에 따로 보인다(0251)
  const externalId = typeof raw.id === "string" ? raw.id : undefined
  const type = modelTypeOf(raw)

  let structuralChildren: SubmodelElement[] = []
  let childKey: "submodelElements" | "value" | "statements" | undefined
  if (modelType === "Submodel") {
    structuralChildren = Array.isArray((obj as Submodel).submodelElements)
      ? (obj as Submodel).submodelElements!
      : []
    childKey = "submodelElements"
  } else if (
    modelType === "SubmodelElementCollection" ||
    modelType === "SubmodelElementList"
  ) {
    structuralChildren = Array.isArray(obj.value)
      ? (obj.value as SubmodelElement[])
      : []
    childKey = "value"
  } else if (modelType === "Entity") {
    structuralChildren = Array.isArray(raw.statements)
      ? (raw.statements as SubmodelElement[])
      : []
    childKey = "statements"
  }

  const rawData = { ...raw }
  if (childKey) delete rawData[childKey]
  const idShort = obj.idShort
  const label = idShort || externalId || referenceValue(obj.semanticId) || modelType

  return {
    id: nextId("aas-node"),
    label,
    type,
    externalId,
    idShort,
    modelType,
    valuePath,
    originalValue: obj.value,
    rawData,
    conceptDescription: linkedConceptDescription(obj.semanticId, conceptDescriptions),
    value: displayValue(raw),
    // 여러 말 값은 고른 값의 언어를 꼬리표로
    badge: typeof raw.valueType === "string" ? (raw.valueType as string) : modelType === "MultiLanguageProperty" ? pickText(obj.value)?.language : undefined,
    valueType: typeof raw.valueType === "string" ? (raw.valueType as string) : undefined,
    contentType: typeof raw.contentType === "string" ? (raw.contentType as string) : undefined,
    ...described(obj.description),
    semanticId: obj.semanticId,
    children: structuralChildren.map((child, index) =>
      mapSubmodelNode(
        child,
        `${valuePath}.${childKey}[${index}]`,
        conceptDescriptions,
      ),
    ),
  }
}

// shell.assetInformation: 글 값 · 특정 자산 식별자 · 썸네일 경로를 잎으로(0251). AAS 요소가 아니라 modelType 은 달지 않는다.
function assetNode(info: Record<string, unknown>, path: string): TreeNode {
  const leaf = (label: string, value: string, key: string): TreeNode => ({ id: nextId("asset-field"), label, type: "Property", idShort: label, valuePath: `${path}.${key}`, value, children: [] })
  const children = Object.entries(info).flatMap(([key, v]) => {
    if (typeof v === "string") return [leaf(key, v, key)]
    if (key === "specificAssetIds" && Array.isArray(v)) {
      return v.flatMap((x, i) => (typeof x?.name === "string" && typeof x?.value === "string" ? [leaf(x.name, x.value, `${key}[${i}]`)] : []))
    }
    const thumbnail = (v as { path?: unknown } | null)?.path
    return typeof thumbnail === "string" ? [leaf(key, thumbnail, key)] : []
  })
  return { id: nextId("asset"), label: "assetInformation", type: "AssetInformation", valuePath: path, rawData: info, children }
}

function mapShell(
  shell: AssetAdministrationShell,
  shellIndex: number,
  submodels: Submodel[],
  conceptDescriptions: ConceptDescription[],
): TreeNode {
  const path = `assetAdministrationShells[${shellIndex}]`
  const rawData = { ...(shell as Record<string, unknown>) }
  delete rawData.submodels

  const children = (shell.submodels ?? []).flatMap((reference) => {
    const key = reference.keys?.[0]
    const submodelIndex = submodels.findIndex(
      (candidate) => candidate.modelType === key?.type && candidate.id === key?.value,
    )
    if (submodelIndex < 0) return []
    return [
      mapSubmodelNode(
        submodels[submodelIndex],
        `submodels[${submodelIndex}]`,
        conceptDescriptions,
      ),
    ]
  })

  return {
    id: nextId("aas"),
    label: shell.idShort || shell.id || "AssetAdministrationShell",
    type: "AssetAdministrationShell",
    externalId: shell.id,
    idShort: shell.idShort,
    modelType: "AssetAdministrationShell",
    valuePath: path,
    rawData,
    ...described(shell.description),
    badge: children.length ? `${children.length}` : undefined, // 서브모델 수
    children: shell.assetInformation ? [assetNode(shell.assetInformation, `${path}.assetInformation`), ...children] : children,
  }
}

function mapConceptDescription(cd: ConceptDescription, index: number): TreeNode {
  return {
    id: nextId("cd"),
    label: cd.idShort || cd.id || "ConceptDescription",
    type: "ConceptDescription",
    externalId: cd.id,
    idShort: cd.idShort,
    modelType: "ConceptDescription",
    valuePath: `conceptDescriptions[${index}]`,
    rawData: { ...(cd as Record<string, unknown>) },
    ...described(cd.description),
  }
}

/** 노드 종류 꼬리표. 규격의 요소 종류(Submodel · Property …)는 그대로, 화면이 만든 노드(뿌리 · 묶음)만 한글. */
export const nodeTypeText = (type: AasNodeType): string => (type === "Environment" ? "환경" : type === "Group" ? "묶음" : type)

export function parseAasTree(env: AasEnvironment): TreeNode {
  uid = 0
  const shells = Array.isArray(env.assetAdministrationShells)
    ? env.assetAdministrationShells
    : []
  const submodels = Array.isArray(env.submodels) ? env.submodels : []
  const conceptDescriptions = Array.isArray(env.conceptDescriptions)
    ? env.conceptDescriptions
    : []

  const shellNodes = shells.map((shell, index) =>
    mapShell(shell, index, submodels, conceptDescriptions),
  )

  // Keep ConceptDescriptions accessible in the single-pane viewer while the
  // model hierarchy itself follows parsingAAS's resolved-reference structure.
  if (conceptDescriptions.length > 0) {
    shellNodes.push({
      id: nextId("cd-group"),
      label: "ConceptDescriptions",
      type: "Group",
      badge: `${conceptDescriptions.length}`,
      children: conceptDescriptions.map(mapConceptDescription),
    })
  }

  return {
    id: nextId("env"),
    label: "AAS 환경",
    type: "Environment",
    children: shellNodes,
  }
}
