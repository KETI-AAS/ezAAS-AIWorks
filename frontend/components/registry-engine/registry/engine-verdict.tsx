"use client"

import { useEffect, useState } from "react"

import { getModelVersion } from "@/lib/deploy-engine/client"
import { readinessView } from "@/lib/register/readiness-view"
import { reviewNoticeOfVersion } from "@/lib/review/review-text"

// 엔진이 이 판에 대해 한 말을 보인다. 출처가 real 이 아니면 「판정 아님」으로 나온다(규칙은 readinessView 한 곳).
export function EngineVerdict({ versionId }: { versionId: number }) {
  const [text, setText] = useState("AI 엔진에 묻는 중")
  useEffect(() => {
    let alive = true
    getModelVersion(versionId).then((r) => {
      if (!alive) return
      // 확인 필요로 끝난 판은 관리자 결정까지 한 함수(reviewNoticeOfVersion)의 글로 보인다. 그 밖은 판정 글 그대로.
      if (r.kind === "ok") setText(reviewNoticeOfVersion(r.data)?.text ?? readinessView(r.data).stateLabel)
      else if (r.kind === "wait") setText("AI 엔진에 연결하지 못했습니다")
      else setText("AI 엔진에서 판정을 받지 못했습니다. 잠시 뒤 다시 확인해 주세요.")
    })
    return () => {
      alive = false
    }
  }, [versionId])
  return <span data-testid="engine-verdict">{text}</span>
}
