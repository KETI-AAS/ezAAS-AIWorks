"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import { getModelVersion } from "@/lib/deploy-engine/client"
import {
  SERVING_POLL_MS,
  createServingWatch,
  type InferenceOutcome,
  type ServingActivity,
  type ServingHold,
  type ServingWatch,
} from "@/lib/jobs/serving-watch"

export type ServingWatchOptions = {
  /** 읽을 때마다 서빙 상태를 알린다(작은 추론 다시 보내기가 on 을 알아챈다). */
  onState?: (versionId: number, state: string) => void
  /** on 이 됐어도 같은 판의 작은 추론이 아직 나가는 중이면 끝내지 않게 한다. */
  hold?: (versionId: number) => ServingHold
  /** 끝 알림 글을 「추론 끝」 · 「추론 실패」 로 정하려고, 이 지켜보기에 딸린 작은 추론이 어떻게 끝났나. */
  outcome?: (versionId: number, since: number) => InferenceOutcome
  /** 읽는 간격(시험이 짧은 값을 넘긴다). */
  intervalMs?: number
}

// 모델 깨우기를 공급자가 지켜본다: 추론 화면을 떠나도 위 띠 칩에 「추론 준비 중」 으로 남고, on 이 되면 끝 알림(「결과 보기」 → 그 추론 화면)이 나간다. 그 판의 작은 추론이 딸려 있으면 끝 알림은 「추론 끝」 · 「추론 실패」 다.
// 읽는 것은 지켜보는 판이 있고 탭이 보일 때만이다. 탭으로 돌아오면 바로 한 번 읽는다. 새로고침 뒤에는 저장해 둔 판을 되살려 다시 지켜본다.
export function useServingWatch(upsert: (activity: ServingActivity) => void, options: ServingWatchOptions = {}) {
  const upsertRef = useRef(upsert)
  const optionsRef = useRef(options)
  useEffect(() => {
    upsertRef.current = upsert
    optionsRef.current = options
  })
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  // 읽기 · 시계 · 저장소는 여기서 한 번 주입한다. 화면이 넘긴 값은 부를 때 ref 로 읽는다.
  const [watch] = useState<ServingWatch>(() =>
    createServingWatch({
      read: getModelVersion,
      upsert: (a) => upsertRef.current(a),
      now: Date.now,
      onState: (v, s) => optionsRef.current.onState?.(v, s),
      hold: (v) => optionsRef.current.hold?.(v) ?? { pending: false, failed: null },
      outcome: (v, since) => optionsRef.current.outcome?.(v, since) ?? null,
    }),
  )

  const stop = useCallback(() => {
    if (timer.current) clearInterval(timer.current)
    timer.current = null
  }, [])

  const start = useCallback(() => {
    if (timer.current || watch.size() === 0 || document.visibilityState !== "visible") return
    timer.current = setInterval(() => {
      void watch.tick().finally(() => {
        if (watch.size() === 0) stop()
      })
    }, optionsRef.current.intervalMs ?? SERVING_POLL_MS)
  }, [watch, stop])

  // 처음 건 판은 바로 한 번 읽는다(이미 켜져 있을 수도 있다).
  const watchServing = useCallback(
    (w: { versionId: number; modelId: string | number; title: string; startedAt?: number }) => {
      if (!watch.watch({ ...w, startedAt: w.startedAt ?? Date.now() })) return
      void watch.tick()
      start()
    },
    [watch, start],
  )

  // 지금 한 번 읽는다(작은 추론이 끝났을 때 — 끝 알림이 다음 간격을 기다리지 않게).
  const poke = useCallback(() => {
    if (watch.size() > 0) void watch.tick()
  }, [watch])

  useEffect(() => {
    watch.restore()
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void watch.tick()
        start()
      } else {
        stop()
      }
    }
    document.addEventListener("visibilitychange", onVisibility)
    if (watch.size() > 0 && document.visibilityState === "visible") void watch.tick()
    start()
    return () => {
      document.removeEventListener("visibilitychange", onVisibility)
      stop()
    }
  }, [watch, start, stop])

  return { watchServing, poke }
}
