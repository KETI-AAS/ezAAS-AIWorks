"use client"

import { useEffect, useState } from "react"

import { RegistrationResult } from "@/components/registry-engine/register/registration-result"
import { getModelVersion } from "@/lib/deploy-engine/client"
import { registeredFromRow, type PrepareLookup } from "@/lib/register/result-from-row"
import type { RegistrationRow } from "@/lib/registry/registrations"
import { EmptyState, ErrorState, LoadingState } from "@/components/states"

// 주소(/register/result/<판>)로 연 등록 결과. 서버가 읽은 등록 행에 엔진의 올리기 검사 잡을 붙여 지금 결과 화면과 같은 부품을 그린다.
// 엔진을 못 읽으면(null) 검사 잡 없이 등록 사실만 보이고 그 말을 적는다 — 검사 상태를 지어내지 않는다.
export function RegistrationResultPage({ row }: { row: RegistrationRow }) {
  const [lookup, setLookup] = useState<{ value: PrepareLookup } | null>(null)

  useEffect(() => {
    let alive = true
    void getModelVersion(row.ai_model_version_id).then((r) => {
      if (alive) setLookup({ value: r.kind === "ok" ? { prepare: r.data.prepare } : null })
    })
    return () => {
      alive = false
    }
  }, [row.ai_model_version_id])

  if (!lookup) {
    return (
      <LoadingState testId="registration-result-loading" label="등록 결과를 읽는 중" rows={4} />
    )
  }
  return (
    <div className="flex flex-col gap-4">
      {lookup.value === null && (
        <p className="text-sm text-muted-foreground" data-testid="registration-result-engine-note">
          AI 엔진에서 추론 준비 검사 상태를 읽지 못했습니다. 등록한 내용만 보입니다.
        </p>
      )}
      <RegistrationResult result={registeredFromRow(row, lookup.value)} />
    </div>
  )
}
