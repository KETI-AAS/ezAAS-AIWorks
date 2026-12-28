"use client"

import { useSyncExternalStore } from "react"

const STORAGE_KEY = "aiworks-training-usage-v1"
const CHANGE_EVENT = "aiworks-training-usage-change"

type UsageCounts = Record<string, number>

function readCounts(): UsageCounts {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}")
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {}
    return parsed as UsageCounts
  } catch {
    return {}
  }
}

function countFor(modelId: string): number {
  const value = readCounts()[modelId]
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0
}

export function recordTrainingCompletion(modelId: string) {
  try {
    const counts = readCounts()
    counts[modelId] = countFor(modelId) + 1
    localStorage.setItem(STORAGE_KEY, JSON.stringify(counts))
    window.dispatchEvent(new Event(CHANGE_EVENT))
  } catch {
    // The training demo remains usable when browser storage is unavailable.
  }
}

export function useTrainingUseCount(modelId: string): number {
  return useSyncExternalStore(
    (callback) => {
      window.addEventListener(CHANGE_EVENT, callback)
      window.addEventListener("storage", callback)
      return () => {
        window.removeEventListener(CHANGE_EVENT, callback)
        window.removeEventListener("storage", callback)
      }
    },
    () => countFor(modelId),
    () => 0,
  )
}
