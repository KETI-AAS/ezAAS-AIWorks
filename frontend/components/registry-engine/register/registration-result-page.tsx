"use client"

import { RotateCcw } from "lucide-react"
import Link from "next/link"
import { useEffect, useState } from "react"

import { InstanceSummary } from "@/components/registry-engine/register/instance-summary"
import { RegisterHeader } from "@/components/registry-engine/register/register-header"
import { RegistrationResult } from "@/components/registry-engine/register/registration-result"
import { LoadingState } from "@/components/states"
import { HubRow } from "@/components/works/hub-pick/hub-list"
import { getModelVersion } from "@/lib/deploy-engine/client"
import type { InstanceFacts } from "@/lib/register/instance-facts"
import { registeredFromRow, type PrepareLookup } from "@/lib/register/result-from-row"
import type { RegistrationRow } from "@/lib/registry/registrations"

// 등록 4단계 「자산 검증」(/register/result/<판>). 1 ~ 3단계와 같은 틀(머리 · 왼쪽 카드 · 오른쪽 작업 칸)로 그린다.
// 서버가 읽은 등록 행에 엔진의 올리기 검사 잡을 붙인다. 엔진을 못 읽으면(null) 등록 사실만 보이고 그 말을 적는다 — 검사 상태를 지어내지 않는다.
export function RegistrationResultPage({ row, instance }: { row: RegistrationRow; instance: InstanceFacts }) {
  const [lookup, setLookup] = useState<{ value: PrepareLookup } | null>(null)
  const [passed, setPassed] = useState(false)

  useEffect(() => {
    let alive = true
    void getModelVersion(row.ai_model_version_id).then((r) => {
      if (alive) setLookup({ value: r.kind === "ok" ? { prepare: r.data.prepare } : null })
    })
    return () => {
      alive = false
    }
  }, [row.ai_model_version_id])

  return (
    <div className="flex flex-col gap-6">
      <RegisterHeader current={3} finished={passed} />
      <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        <nav aria-label="내 Instance 목록" className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
          <h2 className="text-base font-semibold text-muted-foreground">내 Instance 목록</h2>
          <ul className="flex flex-col gap-2">
            <HubRow item={instance} open fetched />
          </ul>
          <Link
            href="/register"
            data-testid="result-register-again"
            className="inline-flex items-center gap-1.5 self-start rounded-lg px-3 py-2 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <RotateCcw aria-hidden className="size-3.5" /> 다른 자산 등록
          </Link>
        </nav>

        <section aria-labelledby="ws-title" className="flex min-w-0 flex-col gap-6">
          <InstanceSummary facts={instance} />

          {lookup ? (
            <RegistrationResult result={registeredFromRow(row, lookup.value)} modelTitle={row.name} engineUnread={lookup.value === null} onPassed={setPassed} />
          ) : (
            <LoadingState testId="registration-result-loading" label="자산 검증 상태를 읽는 중" rows={4} />
          )}
        </section>
      </div>
    </div>
  )
}
