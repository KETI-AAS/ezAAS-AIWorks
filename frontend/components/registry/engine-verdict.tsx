"use client"

import { useEffect, useState } from "react"

import { getModelVersion } from "@/lib/de/client"
import { readinessView } from "@/lib/register/readiness-view"

// 엔진이 이 판에 대해 한 말을 보인다. 출처가 real 이 아니면 「판정 아님」으로 나온다(규칙은 readinessView 한 곳).
export function EngineVerdict({ versionId }: { versionId: number }) {
  const [text, setText] = useState("AI 엔진에 묻는 중")
  useEffect(() => {
    let alive = true
    getModelVersion(versionId).then((r) => {
      if (!alive) return
      if (r.kind === "ok") setText(readinessView(r.data).stateLabel)
      else if (r.kind === "wait") setText("AI 엔진에 닿지 못함 — 판정 아님")
      else setText(`AI 엔진 응답 오류(${r.code}) — 판정 아님`)
    })
    return () => {
      alive = false
    }
  }, [versionId])
  return <span data-testid="engine-verdict">{text}</span>
}
