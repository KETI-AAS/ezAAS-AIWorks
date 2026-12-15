import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { PageContainer, PageHeader } from "@/components/layout/page"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { RegistrationResultPage } from "@/components/registry-engine/register/registration-result-page"
import { LaterVersionResult } from "@/components/registry-engine/register/later-version-result"
import { registeredVersionOfLater } from "@/lib/registry/later-version"
import { getRegistration } from "@/lib/registry/registrations"

// 등록 결과를 판 번호로 다시 붙는 주소. 요청 때 등록 서비스에서 그 판을 읽는다(빌드 때 고정하지 않는다).
export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "등록 결과",
  description: "등록한 모델 버전의 결과와 추론 준비 검사 상태를 다시 봅니다.",
}

export default async function RegistrationResultRoute({ params }: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await params
  if (!/^\d+$/.test(versionId) || Number(versionId) < 1) notFound()
  const r = await getRegistration(Number(versionId))
  if (r.kind === "not_found") notFound()

  return (
    <>
      <PageHeader
        eyebrow="REGISTRATION"
        width="medium"
        breadcrumb={[{ label: "AI 자산 등록", href: "/register" }, { label: `등록 결과 · 버전 ${versionId}` }]}
        title={`등록 결과 · 버전 ${versionId}`}
        description="등록한 모델 버전과 추론 준비 검사 상태입니다."
      />
      <PageContainer width="medium">
        {r.kind === "ok" && registeredVersionOfLater(r.item) !== null ? (
          <LaterVersionResult registeredVersionId={registeredVersionOfLater(r.item) as number} />
        ) : r.kind === "ok" ? (
          <RegistrationResultPage row={r.item} />
        ) : (
          <Alert variant="destructive" data-testid="registration-result-error">
            <AlertTitle>등록 결과를 읽지 못했습니다</AlertTitle>
            <AlertDescription>
              {r.kind === "unreachable" ? "등록 서버에 연결하지 못했습니다. 잠시 뒤 다시 열어 주세요." : r.message}
            </AlertDescription>
          </Alert>
        )}
      </PageContainer>
    </>
  )
}
