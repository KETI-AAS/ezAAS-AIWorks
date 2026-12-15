"use client"

import { useEffect, useRef, useState } from "react"

import { getModelVersion, predict, predictFile, wakeModel } from "@/lib/deploy-engine/client"
import { createSmallRuns, type SmallRun, type SmallRuns } from "@/lib/inference/small-run"

// 작은 추론 보내기 · 다시 보내기를 공급자가 쥔다. 추론 화면은 시작하고 구독해 결과를 받아 볼 뿐이라,
// 화면을 떠났다 돌아와도 보내기가 이어지고 결과를 잃지 않는다. 기다림에 들어가면 서빙 지켜보기를 걸고(onWaiting),
// 끝나면 그 판의 서빙 활동이 진짜 끝에 한 번 끝나도록 한 번 읽게 한다(onSettled).
export function useSmallRuns(handlers: {
  onWaiting: (run: SmallRun) => void
  onSettled: (run: SmallRun, seen: boolean) => void
}): SmallRuns {
  const ref = useRef(handlers)
  useEffect(() => {
    ref.current = handlers
  })
  const [runs] = useState<SmallRuns>(() =>
    createSmallRuns({
      send: { predict, predictFile },
      // 줄 입력은 판 상태를 읽고, 꺼져 있으면 깨운 뒤 켜지면 보낸다(registry 0271 — 깨우기 503 을 콘솔에 남기지 않으려고).
      serving: { read: getModelVersion, wake: wakeModel },
      now: Date.now,
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (t) => clearTimeout(t as ReturnType<typeof setTimeout>),
      onWaiting: (run) => ref.current.onWaiting(run),
      onSettled: (run, seen) => ref.current.onSettled(run, seen),
    }),
  )
  return runs
}
