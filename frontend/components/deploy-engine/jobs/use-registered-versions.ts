"use client"

import { useEffect, useState } from "react"

import { registeredReader } from "@/lib/jobs/registered-reader"
import type { RegisteredVersions } from "@/lib/registry/registered-versions"

// 이 번호들의 등록 행 유무(등록 목록 읽기 한 번 — 종과 같은 기억을 쓴다). 읽는 동안 · 못 읽었으면 unknown 이다.
// versions 의 모양(참조)이 바뀔 때마다 다시 묻는다 — 읽기는 간격을 두고 모자란 때만 일어난다.
export function useRegisteredVersions(versions: readonly number[]): RegisteredVersions {
  const [reg, setReg] = useState<RegisteredVersions>(() => registeredReader.peek())
  useEffect(() => {
    let live = true
    void registeredReader.ensure(versions).then((r) => {
      if (live) setReg(r)
    })
    return () => {
      live = false
    }
  }, [versions])
  return reg
}
