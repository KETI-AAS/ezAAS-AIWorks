// 모델 상세(/models/[id]) 브라우저 탭 제목(0294) — 탭 제목만 보고 어느 모델 · 어느 판(reg-N)인지, 옛 판이면 대신되었다는 것까지 안다.
// 갈래는 화면(app/models/[id]/page.tsx)과 똑같이 나눈다: 살아 있음 · 대신된 옛 판 · 없음(404) · 읽기 실패 · 견본.
// 낱말은 대신된 판 안내(superseded.ts)와 같게 쓴다. 끝의 「· Model」 은 데이터셋 · 짝 상세 제목과 같은 꼴.
import type { Metadata } from "next"

import { isRegistryEngineLive } from "@/lib/config"
import { getModel } from "@/lib/registry-data"
import { getCatalogModel, getSupersededBy } from "./catalog"
import { catalogModelVersion, modelEntryId } from "./catalog-ids"
import { NOT_FOUND } from "./entry-title"

export type CatalogTitleCase =
  | { kind: "live"; versionId: number; name: string }
  | { kind: "superseded"; versionId: number; newVersionId: number }
  | { kind: "missing"; versionId: number }
  | { kind: "unread"; versionId: number }

const SUFFIX = " · Model"

/** 등록된 판(reg-N)의 제목. 순수 함수. */
export function catalogModelTitle(c: CatalogTitleCase): string {
  const entry = modelEntryId(c.versionId)
  switch (c.kind) {
    case "live":
      return `${c.name} (${entry})${SUFFIX}`
    case "superseded":
      return `${entry} · 새 판 ${modelEntryId(c.newVersionId)} 으로 대신됨 (Superseded)${SUFFIX}`
    case "missing":
      return `${entry} · ${NOT_FOUND}${SUFFIX}`
    case "unread":
      return `${entry}${SUFFIX}`
  }
}

/** 견본 모델의 제목. 없으면(또는 라이브라 견본을 보이지 않으면) null. 순수 함수. */
export function sampleModelTitle(name: string | null): string {
  return name === null ? `${NOT_FOUND}${SUFFIX}` : `${name}${SUFFIX}`
}

/**
 * 등록된 판의 경우를 읽는다. 화면과 같은 갈래:
 * 첫 읽기 ok → 살아 있음 · not_found 이면 그때만 /superseded 를 읽어 ok → 대신된 옛 판, 그 밖(not_found · 연결 실패 · 오류) → 없음(화면은 404)
 * · 첫 읽기 연결 실패 · 오류 → 읽기 실패(화면은 불러오지 못함 안내).
 */
export async function readCatalogTitleCase(versionId: number): Promise<CatalogTitleCase> {
  const r = await getCatalogModel(versionId)
  if (r.kind === "ok") return { kind: "live", versionId, name: r.data.name }
  if (r.kind !== "not_found") return { kind: "unread", versionId }
  const s = await getSupersededBy(versionId)
  return s.kind === "ok" ? { kind: "superseded", versionId, newVersionId: s.data } : { kind: "missing", versionId }
}

/** /models/[id] 의 메타데이터. 라이브(등록 서버 연결)에서는 화면처럼 견본 모델을 보이지 않는다. */
export async function modelPageMetadata(id: string): Promise<Metadata> {
  const versionId = catalogModelVersion(id)
  if (versionId !== null) return { title: catalogModelTitle(await readCatalogTitleCase(versionId)) }
  const model = isRegistryEngineLive() ? undefined : getModel(id)
  if (!model) return { title: sampleModelTitle(null) }
  return { title: sampleModelTitle(model.name), description: model.description }
}
