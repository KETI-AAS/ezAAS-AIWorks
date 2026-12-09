// AAS 모델 명판이 밝힌 바탕 모델 이름(카드 0259). 서비스 base_model.base_model_of 와 같은 규칙으로 읽는다:
// AITypeSpecificInformation 안 어느 깊이든(묶음 안으로만) TransferLearning/Name. 빈 글은 없음, 서로 다른 이름이 둘 이상이면 모른다.
// 값이 있으면 등록에서 묻지 않는다(서비스도 답을 버린다).
type Element = { idShort?: string; modelType?: unknown; value?: unknown }

const isCollection = (el: Element | undefined): el is Element & { value: Element[] } => el?.modelType === "SubmodelElementCollection" && Array.isArray(el.value)

/** 글 또는 여러 말 값에서 글 하나(ko → en → 첫 것). */
function textOf(value: unknown): string | null {
  if (typeof value === "string") return value.trim() || null
  if (!Array.isArray(value)) return null
  const filled = (value as { language?: string; text?: unknown }[]).filter((v) => typeof v?.text === "string" && (v.text as string).trim())
  const pick = filled.find((v) => v.language === "ko") ?? filled.find((v) => v.language === "en") ?? filled[0]
  return pick ? (pick.text as string).trim() : null
}

function collect(elements: Element[], out: string[]) {
  for (const el of elements) {
    if (!isCollection(el)) continue
    if (el.idShort === "TransferLearning") {
      const name = textOf(el.value.find((c) => c?.idShort === "Name")?.value)
      if (name) out.push(name)
    }
    collect(el.value, out)
  }
}

export function aasBaseModel(submodel: { submodelElements?: unknown } | null | undefined): string | null {
  const top = Array.isArray(submodel?.submodelElements) ? (submodel.submodelElements as Element[]) : []
  const specific = top.find((el) => el?.idShort === "AITypeSpecificInformation")
  const found: string[] = []
  if (isCollection(specific)) collect(specific.value, found)
  return new Set(found).size === 1 ? found[0] : null
}
