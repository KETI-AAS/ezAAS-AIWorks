// 등록 ① 데이터셋: 이 AAS 의 데이터셋 주소(URIOfTheProduct)로 이미 등록된 데이터셋이 있는지 · 있으면 알리고 이름을 잠근다.
// 엔진은 데이터셋을 이 주소로 찾아, 있으면 그 데이터셋에 이번 판을 더한다(이름은 처음 등록한 것 그대로). 화면도 같은 주소로 미리 안다.
// React 없음. 읽기는 같은 출처의 /api/registered-datasets 중계 하나뿐이다(등록 서비스 GET /catalog/datasets · 읽기 전용).
import type { AasEnvironment } from "@/lib/aas/aas-types"
import { exactSubmodelKind } from "@/lib/aas/ai-submodel"
import { TITLE_MAX, type Draft } from "@/lib/register/draft"

/** 이미 등록된 데이터셋 하나: 주소 · 이름 · 판 수. */
export type RegisteredDataset = { uri: string; name: string; versionCount: number }

const URI_ID_SHORT = "URIOfTheProduct"

type Element = { idShort?: string; modelType?: unknown; value?: unknown }

/**
 * 데이터셋 서브모델의 URIOfTheProduct 값(앞뒤 공백 뗌). 얕은 것부터 찾고, 값이 비면 다음 후보로 간다 — 엔진 find_property 와 같은 규칙.
 * 데이터셋 서브모델이 없거나 값이 없으면 null.
 */
export function aasDatasetUri(env: AasEnvironment): string | null {
  const sm = (env.submodels ?? []).find((s) => exactSubmodelKind(s) === "dataset")
  let level = (Array.isArray(sm?.submodelElements) ? sm.submodelElements : []) as Element[]
  while (level.length) {
    for (const el of level) {
      if (el?.idShort === URI_ID_SHORT && el.modelType === "Property" && typeof el.value === "string" && el.value.trim()) return el.value.trim()
    }
    level = level.flatMap((el) => (Array.isArray(el?.value) ? (el.value as unknown[]).filter((c): c is Element => !!c && typeof c === "object") : []))
  }
  return null
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v)

/** 등록 서비스 GET /catalog/datasets 의 답 → 줄들. 꼴이 틀리면 null(지어내지 않는다). 주소 없는 줄은 건너뛴다. */
export function registeredDatasetsOf(body: unknown): RegisteredDataset[] | null {
  if (!isObj(body) || !Array.isArray(body.items)) return null
  const out: (RegisteredDataset & { id: number })[] = []
  for (const it of body.items) {
    if (!isObj(it)) return null
    const { product_aas_identifier: uri, name, version_count: count, ai_dataset_id: id } = it
    if (typeof name !== "string" || typeof count !== "number") return null
    if (typeof uri === "string" && uri.trim()) out.push({ uri: uri.trim(), name, versionCount: count, id: typeof id === "number" ? id : Infinity })
  }
  // 같은 주소가 두 줄이면 등록 서비스는 번호가 작은 것을 쓴다(목록은 큰 것부터 온다) — 화면도 같은 줄을 고르게 작은 것부터 둔다
  return out.sort((a, b) => (a.id === b.id ? 0 : a.id - b.id)).map(({ id: _, ...row }) => row)
}

/** 이 주소로 이미 등록된 데이터셋. 없으면 null. 이름이 빈 줄은 잠글 이름이 없어 없는 것으로 본다. */
export function reusableDataset(list: readonly RegisteredDataset[] | null, uri: string | null): RegisteredDataset | null {
  if (!uri) return null
  return list?.find((d) => d.uri === uri && d.name.trim() !== "") ?? null
}

/** ① 데이터셋 위에 보이는 알림 한 덩어리. */
export function reuseNotice(r: RegisteredDataset): string {
  return `이 AAS 의 데이터셋은 이미 등록돼 있어요 — 이름 〈${r.name}〉 · 판 ${r.versionCount}개. 파일과 AAS 의 데이터셋 정보가 모두 같으면 기존 판을 그대로 쓰고, 하나라도 다르면 새 판으로 들어가요.`
}

/** 등록하면 어디로 이어지는지 한 줄. 2단계와 등록 직전(3단계)에 같이 보인다. */
export const linkNotice = (r: RegisteredDataset): string => `등록하면 이미 있는 데이터셋 〈${r.name}〉 에 연결돼요. 데이터셋 제목은 바뀌지 않아요.`

/**
 * 잠긴 이름을 초안에 얹은 것. 「다음」 점검 · 요청 재료가 모두 이것을 본다 — 필수 칸 「데이터셋 이름」 은 채운 것으로 친다.
 * 엔진은 이미 있는 데이터셋의 이름을 고치지 않아서 보낸 이름은 쓰이지 않는다. 길이 한도(TITLE_MAX)만 넘지 않게 한다.
 */
export function withReusedName(draft: Draft, r: RegisteredDataset | null): Draft {
  if (!r) return draft
  const title = r.name.length > TITLE_MAX ? r.name.slice(0, TITLE_MAX) : r.name
  return draft.dataset.title === title ? draft : { ...draft, dataset: { ...draft.dataset, title } }
}

/** 등록된 데이터셋 목록 읽기(브라우저). 닿지 못하거나 꼴이 틀리면 null — 알림 없이 지금처럼 이름을 직접 적는다. */
export async function loadRegisteredDatasets(fetcher: typeof fetch = fetch): Promise<RegisteredDataset[] | null> {
  try {
    const res = await fetcher("/api/registered-datasets?limit=200", { cache: "no-store" })
    if (!res.ok) return null
    return registeredDatasetsOf(await res.json())
  } catch {
    return null
  }
}
