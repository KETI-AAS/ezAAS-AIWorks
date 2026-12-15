import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { AlertCircle } from "lucide-react"

import { DatasetAasDetail } from "@/components/aas-catalog/dataset-aas-detail"
import { PageContainer, PageHeader } from "@/components/layout/page"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { parseDatasetAas } from "@/lib/aas-catalog/dataset-aas"
import { loadDatasetAas } from "@/lib/aas-catalog/load"

export const dynamic = "force-dynamic"

type Props = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params
  return { title: `데이터셋 AAS ${decodeURIComponent(id)}` }
}

export default async function DatasetAasPage({ params }: Props) {
  const { id: raw } = await params
  const id = decodeURIComponent(raw)
  const r = await loadDatasetAas(id)
  if (r.kind === "not_found") notFound()
  if (r.kind !== "ok") {
    return (
      <>
        <PageHeader
          eyebrow="DATASET AAS"
          title="데이터셋 AAS"
          breadcrumb={[{ label: "홈", href: "/" }, { label: "AAS 카탈로그", href: "/aas" }, { label: id }]}
        />
        <PageContainer>
          <Alert variant="destructive">
            <AlertCircle />
            <AlertTitle>데이터셋 AAS 를 읽지 못했습니다</AlertTitle>
            <AlertDescription>
              {r.kind === "off"
                ? "DatasetEngine 주소가 설정되지 않았습니다. 저장소 루트 .env 를 확인해 주세요."
                : r.message}
            </AlertDescription>
          </Alert>
        </PageContainer>
      </>
    )
  }
  return (
    <DatasetAasDetail
      datasetId={id}
      view={parseDatasetAas(r.env)}
      summary={r.summary}
      rawJson={JSON.stringify(r.env, null, 2)}
    />
  )
}
