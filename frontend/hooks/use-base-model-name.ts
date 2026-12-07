"use client"

import { useEffect, useState } from "react"

import { REGISTERED_LIST_LIMIT } from "@/lib/registry/registered-versions"
import { modelNameOfVersion } from "@/lib/training/trained-name"

const READ_TIMEOUT_MS = 5_000

// 학습의 바탕이 된 판의 모델 이름을 등록 목록(같은 출처 중계)에서 읽는다. ready 가 되기 전에는 「등록」 을 누를 수 없다.
// 못 읽었거나 목록에 없으면 name 은 null 이다(등록은 막지 않는다).
export function useBaseModelName(versionId: number | null): { ready: boolean; name: string | null } {
  const [read, setRead] = useState<{ versionId: number; name: string | null } | null>(null)
  useEffect(() => {
    if (versionId === null) return
    let alive = true
    void fetch(`/api/model-registrations?limit=${REGISTERED_LIST_LIMIT}`, { cache: "no-store", signal: AbortSignal.timeout(READ_TIMEOUT_MS) })
      .then(async (res) => (res.ok ? modelNameOfVersion(await res.json(), versionId) : null))
      .catch(() => null)
      .then((name) => {
        if (alive) setRead({ versionId, name })
      })
    return () => {
      alive = false
    }
  }, [versionId])

  if (versionId === null) return { ready: true, name: null }
  return read?.versionId === versionId ? { ready: true, name: read.name } : { ready: false, name: null }
}
