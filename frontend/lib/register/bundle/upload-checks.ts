// 올리는 순간의 어긋남(카드 0237 4-3 · 발견 53). React 없음. 알리기만 하고 등록은 막지 않는다.
// 「이 AAS 의 모델이 아닌 것 같습니다」 는 등록 뒤 판정(conflict-candidates otherModelReason · 0243)과 같은 두 경우만이다:
// AAS 의 파일 확장자와 올린 모델 파일이 다름 · 적은 출력 이름이 기준 답 열에 하나도 없음(column-checks).
// 프레임워크 이름만 다른 것은 tools.ts 의 글 그대로다 — 등록 뒤 고쳐 저장하면 지나간다.
import { extensionOf, MODEL_ACCEPT } from "@/lib/register/bundle/tools"

export const OTHER_MODEL = "이 AAS 의 모델이 아닌 것 같습니다 — 파일 · AAS 를 확인하세요"

const KNOWN = new Set(MODEL_ACCEPT.split(","))

/** AAS 의 파일 확장자 글 → 확장자들. 엔진 prep/nameplate.py _extensions 의 규칙: 점이 있으면 그것, 낱말 하나면 그것, 여럿이면 아는 것만. */
export function aasExtensions(raw: string): string[] {
  const low = raw.trim().toLowerCase()
  const dotted = [...low.matchAll(/\.([a-z][a-z0-9]{0,11})\b/g)].map((m) => `.${m[1]}`)
  if (dotted.length > 0) return [...new Set(dotted)]
  const words = low.split(/[\s,;/()|]+/).filter((w) => /^[a-z0-9]{1,12}$/.test(w))
  const found = words.map((w) => `.${w}`)
  return words.length === 1 ? found : [...new Set(found.filter((e) => KNOWN.has(e)))]
}

/** 올린 모델 파일들 중 AAS 의 확장자인 것이 하나도 없으면 한 줄. 어느 한쪽을 모르면 없음. */
export function extensionNote(modelNames: readonly string[], aasRaw: string): string | null {
  const declared = aasExtensions(aasRaw)
  if (declared.length === 0 || modelNames.length === 0) return null
  const given = [...new Set(modelNames.map(extensionOf))]
  if (given.some((e) => declared.includes(e))) return null
  return `${OTHER_MODEL}. AAS 의 파일 확장자는 ${declared.join(" · ")} 인데 올린 모델 파일은 ${given.map((e) => e || "확장자 없음").join(" · ")} 입니다`
}

/** sklearn ColumnTransformer 가 붙인 머리말 — 이 이름이 입력 칸이 되면 사람이 보낼 수 없다. */
const TRANSFORMED = /^(numeric__|categorical__|missingindicator_)/

/** fromDataset: 기준 입력을 데이터셋 파일에서 채웠다(고칠 것은 데이터셋 파일이다). */
export function transformedNote(columns: readonly string[], fromDataset = false): string | null {
  const found = columns.filter((c) => TRANSFORMED.test(c))
  if (found.length === 0) return null
  const shown = found[0] + (found.length > 1 ? ` 외 ${found.length - 1}개` : "")
  return fromDataset
    ? `데이터셋 파일의 열이 전처리 뒤 이름입니다(${shown}) — 모델 입력 전 원래 열로 된 데이터셋 파일을 올려 주세요`
    : `기준 입력의 열이 전처리 뒤 이름입니다(${shown}) — 모델 입력 전 원래 열로 만든 기준 입력을 올려 주세요`
}
