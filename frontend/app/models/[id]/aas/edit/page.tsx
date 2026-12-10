import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { isRegistryEngineLive } from "@/lib/config"
import { aasEditTitle } from "@/lib/registry/entry-title"

import { AasEditLayout } from "@/components/registry/aas-edit-layout"
import { buildModelAasEnv } from "@/lib/aas/mock-aas"
import { getModel, models } from "@/lib/registry-data"

// 연결 여부(REGISTRY_ENGINE_URL)를 요청 때 읽는다.
export const dynamic = "force-dynamic"

export function generateStaticParams() {
  return models.map((m) => ({ id: m.id }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  // 페이지와 같은 갈래(0305): 등록 서버에 연결되어 있으면 늘 404 라 이름을 넘기지 않는다.
  const model = isRegistryEngineLive() ? undefined : getModel(id)
  return { title: aasEditTitle(model?.name) }
}

export default async function ModelAasEditPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  // 라이브(DB 연결): 등록된 AAS 를 고쳐 저장하는 길(쓰기 API)이 아직 없고 예시 자산도 보이지 않는다.
  if (isRegistryEngineLive()) notFound()
  const model = getModel(id)
  if (!model) notFound()

  return (
    <AasEditLayout
      entityId={model.id}
      entityKind="model"
      title={model.name}
      listLabel="AI Model"
      listHref="/models"
      backHref={`/models/${model.id}`}
      versionMeta={model.versions}
      env={buildModelAasEnv(model)}
    />
  )
}
