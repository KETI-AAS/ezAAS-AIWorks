"use client"

import { useMemo, useSyncExternalStore } from "react"

const STORAGE_KEY = "aiworks-training-history-v1"
const CHANGE_EVENT = "aiworks-training-history-change"

export type TrainingHistoryEntry = {
  id: string
  modelId: string
  modelName: string
  version: string
  fileName: string
  mode: "quick" | "precise"
  epoch: number
  splitRatio?: [number, number, number]
  completedAt: string
}

function parseHistory(raw: string): TrainingHistoryEntry[] {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((entry): entry is TrainingHistoryEntry =>
      entry !== null && typeof entry === "object" &&
      typeof entry.id === "string" && typeof entry.modelId === "string" &&
      typeof entry.modelName === "string" && typeof entry.version === "string" &&
      typeof entry.fileName === "string" && typeof entry.completedAt === "string" && Number.isFinite(Date.parse(entry.completedAt)) &&
      (entry.mode === "quick" || entry.mode === "precise") &&
      typeof entry.epoch === "number" && Number.isFinite(entry.epoch) && entry.epoch > 0 &&
      (entry.splitRatio === undefined || (Array.isArray(entry.splitRatio) && entry.splitRatio.length === 3 && entry.splitRatio.every((value: unknown) => typeof value === "number" && Number.isFinite(value)))),
    )
  } catch {
    return []
  }
}

function getSnapshot() {
  try {
    return localStorage.getItem(STORAGE_KEY) || "[]"
  } catch {
    return "[]"
  }
}

function subscribe(callback: () => void) {
  window.addEventListener(CHANGE_EVENT, callback)
  window.addEventListener("storage", callback)
  return () => {
    window.removeEventListener(CHANGE_EVENT, callback)
    window.removeEventListener("storage", callback)
  }
}

export function saveTrainingHistory(entry: Omit<TrainingHistoryEntry, "id" | "completedAt">) {
  try {
    const next: TrainingHistoryEntry = {
      ...entry,
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      completedAt: new Date().toISOString(),
    }
    const history = parseHistory(getSnapshot())
    localStorage.setItem(STORAGE_KEY, JSON.stringify([next, ...history].slice(0, 200)))
    window.dispatchEvent(new Event(CHANGE_EVENT))
  } catch {
    // Keep the training demo usable when browser storage is unavailable.
  }
}

export function useTrainingHistory(): TrainingHistoryEntry[] {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, () => "[]")
  return useMemo(() => parseHistory(snapshot), [snapshot])
}
