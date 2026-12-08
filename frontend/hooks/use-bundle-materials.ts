"use client"

// 등록 2 단계 모델 묶음의 파일들(기준 입력 · 답 · 실행 코드 · zip)과 고른 순간 점검(카드 0226). 모델 파일 상태는 등록 흐름이 든다.
// 점검 규칙은 lib/register/bundle 에 있고 여기는 파일을 읽어 넘기기만 한다. 읽는 중에는 「아직」 으로 본다(다음 단추가 막힌다).
import { useEffect, useMemo, useState } from "react"

import { judgeMaterials, type MaterialsInput } from "@/lib/register/bundle/materials"
import { readReferenceFile, type ReferenceRead, type ReferenceSide } from "@/lib/register/bundle/reference"
import { zipReport, type ZipReport } from "@/lib/register/bundle/zip-top"
import type { ModelPath } from "@/lib/register/question-flow"

/** 고른 파일을 비동기로 읽은 값. 파일이 바뀌면 앞 파일의 값은 쓰지 않는다. */
function useRead<T>(file: File | null, read: (file: File) => Promise<T>, key: string): T | null {
  const [done, setDone] = useState<{ file: File; key: string; value: T } | null>(null)
  useEffect(() => {
    if (!file) return
    let stale = false
    void read(file).then((value) => {
      if (!stale) setDone({ file, key, value })
    })
    return () => {
      stale = true
    }
    // read 는 key 가 같으면 같은 일을 한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, key])
  return done && done.file === file && done.key === key ? done.value : null
}

const readSide = (side: ReferenceSide) => (file: File): Promise<ReferenceRead> => readReferenceFile(file, side)

export type BundleContext = Pick<MaterialsInput, "target" | "problem" | "classValues" | "aasTool"> & {
  modelFile: File | null
  /** 표 모델이면 zip 묶음에도 기준 파일이 있어야 한다. */
  needReference: boolean
}

export function useBundleMaterials(c: BundleContext) {
  const [path, setPath] = useState<ModelPath | null>(null) // 올리기 방법(0237). 고르기 전에는 null
  const [refInput, setRefInput] = useState<File | null>(null)
  const [refAnswer, setRefAnswer] = useState<File | null>(null)
  const [entry, setEntry] = useState<File | null>(null)
  const [requirements, setRequirements] = useState<File | null>(null)
  const [zip, setZip] = useState<File | null>(null)
  const input = useRead(refInput, readSide("기준 입력"), "input")
  const answer = useRead(refAnswer, readSide("기준 답"), "answer")
  const zipSeen: ZipReport | null = useRead(zip, (file) => zipReport(file, c.needReference), `zip-${c.needReference}`)
  const classValues = c.classValues.join(";")
  const judged = useMemo(
    () =>
      judgeMaterials({
        modelFileName: c.modelFile?.name ?? null, entry, requirements, input, answer,
        target: c.target, problem: c.problem, classValues: classValues ? classValues.split(";") : [], aasTool: c.aasTool,
      }),
    [c.modelFile, entry, requirements, input, answer, c.target, c.problem, classValues, c.aasTool],
  )
  const reset = () => {
    setPath(null)
    setRefInput(null)
    setRefAnswer(null)
    setEntry(null)
    setRequirements(null)
    setZip(null)
  }
  return {
    path, setPath,
    refInput, setRefInput, refAnswer, setRefAnswer, entry, setEntry, requirements, setRequirements, zip, setZip,
    judged,
    /** 읽은 기준 입력(읽는 중 · 안 골랐으면 null) */
    input,
    /** 읽은 기준 답(읽는 중 · 안 골랐으면 null) — 라벨 미리 채움이 쓴다(0231) */
    answer,
    zipSeen,
    reset,
  }
}

export type BundleMaterials = ReturnType<typeof useBundleMaterials>
