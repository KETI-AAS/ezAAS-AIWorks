import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { RegistrationResultPage } from "@/components/register/registration-result-page"
import { LaterVersionResult } from "@/components/register/later-version-result"
import { registeredVersionOfLater } from "@/lib/registry/later-version"
import { getRegistration } from "@/lib/registry/registrations"

// 등록 결과를 판 번호로 다시 붙는 주소. 요청 때 등록 서비스에서 그 판을 읽는다(빌드 때 고정하지 않는다).
export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "등록 결과 — AAS AIWorks",
  description: "등록한 모델 버전의 결과와 추론 준비 검사 상태를 다시 봅니다.",
}

export default async function RegistrationResultRoute({ params }: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await params
  if (!/^\d+$/.test(versionId) || Number(versionId) < 1) notFound()
  const r = await getRegistration(Number(versionId))
  if (r.kind === "not_found") notFound()

  return (
    <div className="flex flex-col">
      <section className="border-b border-border bg-muted/30 px-4 py-8 md:px-8 md:py-10">
        <div className="mx-auto flex max-w-5xl flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">등록 결과 · 버전 {versionId}</h1>
          <p className="text-sm leading-relaxed text-muted-foreground md:text-base">등록한 모델 버전과 추론 준비 검사 상태입니다.</p>
        </div>
      </section>
      <div className="mx-auto w-full max-w-5xl px-4 py-8 md:px-8 md:py-10">
        {r.kind === "ok" && registeredVersionOfLater(r.item) !== null ? (
          <LaterVersionResult registeredVersionId={registeredVersionOfLater(r.item) as number} />
        ) : r.kind === "ok" ? (
          <RegistrationResultPage row={r.item} />
        ) : (
          <p className="text-sm text-destructive" role="alert" data-testid="registration-result-error">
            {r.kind === "unreachable" ? "등록 서버에 연결하지 못했습니다. 잠시 뒤 다시 열어 주세요." : `${r.message} (${r.code})`}
          </p>
        )}
      </div>
    </div>
  )
}
