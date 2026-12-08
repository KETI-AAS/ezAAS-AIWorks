// AAS 의 데이터셋 서브모델이 이름을 주었나. React 없음(카드 0242).
// 서비스 규칙과 같다(services/model-registry/app/dataset.py): 서브모델 맨 위 idShort "Name" Property 의 빈 값 아닌 것, 빈 자리 글이면 없음.
// 맨 위만 본다(0256 감사 13): 안쪽 컬렉션의 Name 은 파일 항목 이름(…csv)이라 데이터셋 이름이 아니다 — 12-08 Hub 212 중 맨 위 Name 0 · 안쪽만 5(모두 파일 이름).
// 이름이 있으면 서비스는 2 단계 제목을 쓰지 않으므로(with_screen_title) 화면도 제목 칸을 묻지 않는다.
import type { Submodel } from "@/lib/aas/aas-types"
import { isNamePlaceholder } from "@/lib/registry/dataset-name"

export function aasDatasetName(sm: Submodel | undefined): string | null {
  for (const el of sm?.submodelElements ?? []) {
    if (el.idShort !== "Name" || el.modelType !== "Property") continue
    const value = String(el.value ?? "").trim()
    if (value) return isNamePlaceholder(value) ? null : value
  }
  return null
}
