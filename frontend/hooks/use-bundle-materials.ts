"use client"

// 등록 2 단계 모델 묶음의 파일들(기준 입력 · 답 · 실행 코드 · zip)과 고른 순간 점검(카드 0226). 모델 파일 상태는 등록 흐름이 든다.
// 점검 규칙은 lib/register/bundle 에 있고 여기는 파일을 읽어 넘기기만 한다. 읽는 중에는 「아직」 으로 본다(다음 단추가 막힌다).
import { useEffect, useMemo, useState } from "react"

import { autoTable, cellKey, readDatasetHead, tableRead, type AutoTable, type Edits } from "@/lib/register/bundle/auto-input"
import { judgeMaterials, type MaterialsInput } from "@/lib/register/bundle/materials"
import { MAX_REFERENCE_BYTES, parseReference, readReferenceFile, referenceRows, type ReferenceRead, type ReferenceSide } from "@/lib/register/bundle/reference"
import { extensionNote, transformedNote } from "@/lib/register/bundle/upload-checks"
import { parseZipMeta, readZipMeta, type ZipMeta } from "@/lib/register/bundle/zip-meta"
import { seenZip, type Role, type ZipSeen } from "@/lib/register/bundle/zip-map"
import { itemText, readZip, type ZipItem } from "@/lib/register/bundle/zip-top"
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

/** zip 안 기준 파일의 열 이름. 없거나 못 읽으면 빈 목록. */
async function zipColumns(file: Blob, item: ZipItem | undefined): Promise<string[]> {
  const text = item ? await itemText(file, item, MAX_REFERENCE_BYTES) : null
  const read = text === null ? null : parseReference(text, "reference.json")
  return read?.ok ? read.file.columns : []
}

const readSide = (side: ReferenceSide) => (file: File): Promise<ReferenceRead> => readReferenceFile(file, side)

export type BundleContext = Pick<MaterialsInput, "target" | "problem" | "classValues" | "aasTool"> & {
  modelFile: File | null
  /** 표 모델이면 zip 묶음에도 기준 파일이 있어야 한다. */
  needReference: boolean
  /** AAS 가 말한 모델 파일 확장자 글(없으면 빈 글) */
  aasExtension: string
  /** 학습 데이터셋 파일 — 표 모델의 기준 입력을 이 파일 앞 줄에서 채운다(0237 B-①) */
  datasetFile: File | null
}

/** 기준 입력 자동 채움의 상태. off: 표 모델이 아니거나 데이터셋 파일이 없다(파일로 올린다). */
export type AutoInput =
  | { state: "off" | "reading" }
  | { state: "failed"; reason: string }
  | ({ state: "table"; setCell: (row: number, column: number, value: string) => void } & AutoTable)

export function useBundleMaterials(c: BundleContext) {
  const [path, setPath] = useState<ModelPath | null>(null) // 올리기 방법(0237). 고르기 전에는 null
  const [refInput, setRefInput] = useState<File | null>(null)
  const [refAnswer, setRefAnswer] = useState<File | null>(null)
  const [entry, setEntry] = useState<File | null>(null)
  const [requirements, setRequirements] = useState<File | null>(null)
  const [zip, setZip] = useState<File | null>(null)
  const manualInput = useRead(refInput, readSide("기준 입력"), "input")
  const answer = useRead(refAnswer, readSide("기준 답"), "answer")
  const source = c.needReference ? c.datasetFile : null
  const head = useRead(source, (file) => readDatasetHead(file, c.target), `head-${c.target}`)
  // 고친 칸은 그 데이터셋 파일 · 타깃 열에서만 유효하다
  const [edits, setEdits] = useState<{ file: File; target: string; cells: Edits } | null>(null)
  const cells = edits && edits.file === source && edits.target === c.target ? edits.cells : null
  const answerRows = answer?.ok ? referenceRows(answer.file).length : null
  const table = useMemo(() => (head?.ok ? autoTable(head, answerRows, cells ?? {}) : null), [head, answerRows, cells])
  // 사람이 기준 입력 파일을 올리면(기준 답과 짝인 것) 그 파일이 자동 표를 대신한다(검수 72)
  const filled = refInput ? null : table
  const input = useMemo<ReferenceRead | null>(
    () => (filled ? tableRead(filled) : manualInput),
    [filled, manualInput],
  )
  const setCell = (row: number, column: number, value: string) => {
    if (source) setEdits({ file: source, target: c.target, cells: { ...cells, [cellKey(row, column)]: value } })
  }
  const auto: AutoInput = !source || refInput
    ? { state: "off" }
    : table
      ? { state: "table", ...table, setCell }
      : head && !head.ok
        ? { state: "failed", reason: head.reason }
        : { state: "reading" }
  // zip 목록은 한 번 읽고, 역할 고르기(그 zip 에서만 유효)에 따라 계획을 다시 센다. 읽는 중이면 null
  const zipItems = useRead(zip, async (file) => ({ items: await readZip(file) }), "zip")
  const [zipPicks, setZipPicks] = useState<{ file: File; roles: Record<string, Role> } | null>(null)
  const roles = zipPicks && zipPicks.file === zip ? zipPicks.roles : null
  const zipSeen: ZipSeen | null = useMemo(() => (zipItems ? seenZip(zipItems.items, roles ?? {}, c.needReference) : null), [zipItems, roles, c.needReference])
  /** 한 자리 역할(실행 코드 · 기준 입력 · 기준 답 · 라이브러리 목록)은 새로 고른 파일이 가진다. */
  const setZipRole = (path: string, role: Role) => {
    if (!zip) return
    const kept = Object.entries(roles ?? {}).filter(([, held]) => role === "model" || role === "none" || held !== role)
    setZipPicks({ file: zip, roles: { ...Object.fromEntries(kept), [path]: role } })
  }
  // 묶음 맨 위 meta.json(엔진이 먼저 읽는 값) — 앞 답과 맞대어 다르면 zip 물음에서 알린다(0256 감사 5). 못 읽으면 null
  const zipMeta: ZipMeta | null = useRead(zip, async (file) => { const t = await readZipMeta(file); return t === null ? null : parseZipMeta(t) }, "zip-meta")
  // 올리는 순간의 어긋남(0237 4-3). zip 은 지금 역할 표가 가리키는 파일을 본다(이름을 바꿔 고른 것도)
  const zipRow = (role: Role) => zipSeen?.rows.find((r) => r.role === role && r.to)
  const zipRefPaths = [zipRow("refInput")?.path, zipRow("refAnswer")?.path]
  const zipRefs = useRead(
    zipSeen?.items ? zip : null,
    async (file) => {
      const [inputItem, answerItem] = zipRefPaths.map((path) => zipSeen?.items?.find((i) => i.raw === path))
      return { input: await zipColumns(file, inputItem), answer: await zipColumns(file, answerItem) }
    },
    `refs-${zipRefPaths.join("|")}`,
  )
  const zipModels = zipSeen?.rows.filter((r) => r.role === "model" && r.to).map((r) => r.path) ?? []
  const checks = {
    /** 파일을 하나씩: 모델 파일 확장자 · 기준 입력 열 이름 */
    extension: c.modelFile ? extensionNote([c.modelFile.name], c.aasExtension) : null,
    transformed: input?.ok ? transformedNote(input.file.columns, !!filled) : null,
    /** zip: 같은 둘 + 기준 답 열(출력 이름과는 화면이 맞댄다) */
    zipExtension: zip ? extensionNote(zipModels, c.aasExtension) : null,
    zipTransformed: transformedNote(zipRefs?.input ?? []),
    zipAnswerColumns: zipRefs?.answer ?? [],
  }
  const classValues = c.classValues.join(";")
  const judged = useMemo(
    () =>
      judgeMaterials({
        modelFileName: c.modelFile?.name ?? null, entry, requirements, input, answer, answerPicked: !!refAnswer,
        target: c.target, problem: c.problem, classValues: classValues ? classValues.split(";") : [], aasTool: c.aasTool,
      }),
    [c.modelFile, entry, requirements, input, answer, refAnswer, c.target, c.problem, classValues, c.aasTool],
  )
  const reset = () => {
    setPath(null)
    setRefInput(null)
    setRefAnswer(null)
    setEntry(null)
    setRequirements(null)
    setZip(null)
    setEdits(null)
    setZipPicks(null)
  }
  return {
    path, setPath,
    refInput, setRefInput, refAnswer, setRefAnswer, entry, setEntry, requirements, setRequirements, zip, setZip,
    judged,
    /** 읽은 기준 입력(자동 채움이면 그 표, 아니면 올린 파일. 읽는 중 · 없으면 null) */
    input,
    auto,
    /** 데이터셋 파일에서 채울 표가 있다(올린 기준 입력 파일이 대신하고 있어도) */
    autoAvailable: !!table,
    /** 읽은 기준 답(읽는 중 · 안 골랐으면 null) — 라벨 미리 채움이 쓴다(0231) */
    answer,
    zipSeen,
    setZipRole,
    checks,
    zipMeta,
    reset,
  }
}

export type BundleMaterials = ReturnType<typeof useBundleMaterials>
