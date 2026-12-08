// 등록 1 단계 「찾은 자리」(카드 0250): 고른 AAS 의 어느 서브모델을 무엇으로 모델 · 데이터셋이라 보았고, 거기서 무슨 값을 읽었나. React 없음.
// 판별은 extract-metadata(analyzeAas)가 한 것 그대로 — 여기는 그 근거(foundBy)와 이미 읽는 값(버전 · 프레임워크 · 파이썬 버전 · 파일 형식)을 글로 옮길 뿐이다.
// 짐작은 짐작이라고 쓴다. 값이 없으면 지어내지 않고 「AAS 에 적히지 않음」.
import type { AasAnalysis, AssetKind, FoundBy } from "@/lib/aas/extract-metadata"
import { extractDatasetMeta, extractModelMeta } from "@/lib/aas/extract-metadata"
import { aasPythonVersion } from "@/lib/aas/python-version"
import { FIELD_NAME } from "@/lib/register/field-names"
import { NOTE_TEXT } from "@/lib/register/question-text"

export type FoundKind = Exclude<AssetKind, "none">

export type FoundLine = { label: string; value: string; missing: boolean }

export type FoundWhere =
  | { found: true; kind: FoundKind; submodel: string; by: FoundBy["by"]; basis: string; key: string | null; values: FoundLine[] }
  | { found: false; kind: FoundKind; reason: string }

export const FOUND_TEXT = {
  name: { model: "모델 정보", dataset: "데이터셋 정보" },
  submodel: "서브모델",
  semantic: "의미 번호 (semanticId) 가 알려진 목록과 같음",
  idShort: "서브모델 이름 (idShort) 이 알려진 목록과 같음",
  guess: "이름 · 설명 글로 짐작 — 아래 AAS 트리에서 맞는지 확인해 주세요",
  notFound: (n: number) => `이 AAS 의 서브모델 ${n}개 중 의미 번호 · 이름이 맞는 것이 없습니다`,
  version: "버전 (Version)",
  fileType: "파일 형식 (File type)",
} as const

function line(label: string, value: string | null | undefined): FoundLine {
  const v = (value ?? "").trim()
  return v ? { label, value: v, missing: false } : { label, value: NOTE_TEXT.notInAas, missing: true }
}

/** 지금 고른(assignments) 서브모델 하나의 「찾은 자리」. 그 종류로 고른 서브모델이 없으면 못 찾음. */
export function foundWhere(analysis: AasAnalysis, assignments: Readonly<Record<string, AssetKind>>, kind: FoundKind): FoundWhere {
  const hit = analysis.submodels.find((s) => assignments[s.key] === kind)
  if (!hit || !hit.foundBy) return { found: false, kind, reason: FOUND_TEXT.notFound(analysis.submodels.length) }
  const sm = hit.submodel
  const values =
    kind === "model"
      ? (() => {
          const m = extractModelMeta(sm)
          return [line(FOUND_TEXT.version, m.version), line(FIELD_NAME.framework, m.framework), line(FIELD_NAME.python, aasPythonVersion(sm))]
        })()
      : (() => {
          const d = extractDatasetMeta(sm)
          return [line(FOUND_TEXT.version, d.version), line(FOUND_TEXT.fileType, d.fileType)]
        })()
  const by = hit.foundBy.by
  return {
    found: true,
    kind,
    submodel: hit.idShort,
    by,
    basis: by === "semantic" ? FOUND_TEXT.semantic : by === "idShort" ? FOUND_TEXT.idShort : FOUND_TEXT.guess,
    key: hit.foundBy.by === "semantic" ? hit.foundBy.value : null,
    values,
  }
}
