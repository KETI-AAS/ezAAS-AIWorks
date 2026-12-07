// AAS 의 데이터셋 서브모델이 이름을 주었나. React 없음(카드 0242).
// 서비스 규칙과 같다(services/model-registry/app/dataset.py): 얕은 것부터 idShort "Name" Property 의 빈 값 아닌 것, 빈 자리 글이면 없음.
// 이름이 있으면 서비스는 2 단계 제목을 쓰지 않으므로(with_screen_title) 화면도 제목 칸을 묻지 않는다.
import type { Submodel, SubmodelElement } from "@/lib/aas/aas-types"
import { isNamePlaceholder } from "@/lib/registry/dataset-name"

const isElement = (v: unknown): v is SubmodelElement => typeof v === "object" && v !== null

export function aasDatasetName(sm: Submodel | undefined): string | null {
  let level: SubmodelElement[] = sm?.submodelElements ?? []
  while (level.length) {
    for (const el of level) {
      if (el.idShort !== "Name" || el.modelType !== "Property") continue
      const value = String(el.value ?? "").trim()
      if (value) return isNamePlaceholder(value) ? null : value
    }
    level = level.flatMap((el) => (Array.isArray(el.value) ? el.value.filter(isElement) : []))
  }
  return null
}
