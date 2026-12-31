import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { LaterVersionResult } from "@/components/registry-engine/register/later-version-result"
import { RegisterHeader } from "@/components/registry-engine/register/register-header"
import { RegistrationResultPage } from "@/components/registry-engine/register/registration-result-page"
import { registeredVersionOfLater } from "@/lib/registry/later-version"
import { getRegistration } from "@/lib/registry/registrations"
import { sourceInstance } from "@/lib/registry/source-instance"

// 등록 4단계 「자산 검증」. 판 번호로 다시 붙는 주소라 요청 때 등록 서비스에서 그 판을 읽는다(빌드 때 고정하지 않는다).
export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "자산 검증",
  description: "등록한 AI 자산의 검증 결과를 봅니다.",
}

export default async function RegistrationResultRoute({ params }: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await params
  if (!/^\d+$/.test(versionId) || Number(versionId) < 1) notFound()
  const r = await getRegistration(Number(versionId))
  if (r.kind === "not_found") notFound()
  const later = r.kind === "ok" ? registeredVersionOfLater(r.item) : null

  // 폭 · 여백은 1 ~ 3단계(app/register/page.tsx)와 같다.
  return (
    <main className="mx-auto flex w-full max-w-[1600px] flex-col gap-7 px-4 py-8 md:px-8">
      {r.kind === "ok" && later === null ? (
        <RegistrationResultPage key={r.item.ai_model_version_id} row={r.item} instance={await sourceInstance(r.item)} />
      ) : (
        <>
          <RegisterHeader current={3} />
          {later !== null ? (
            <div className="rounded-2xl bg-card p-6 ring-1 ring-border md:p-8">
              <LaterVersionResult registeredVersionId={later} />
            </div>
          ) : (
            <Alert variant="destructive" data-testid="registration-result-error">
              <AlertTitle>등록 결과를 읽지 못했어요</AlertTitle>
              <AlertDescription>
                {r.kind === "error" ? r.message : "등록 서버에 연결하지 못했어요. 잠시 뒤 다시 열어 주세요."}
              </AlertDescription>
            </Alert>
          )}
        </>
      )}
    </main>
  )
}
