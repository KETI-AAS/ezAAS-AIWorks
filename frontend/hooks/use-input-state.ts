"use client"

import { useCallback, useMemo, useState } from "react"

import type { CsvFileInfo } from "@/components/inference/csv-panel"
import { checkRows } from "@/lib/inference/checks"
import type { InputField } from "@/lib/inference/contract"
import { switchEffect, type InputTab } from "@/lib/inference/run-gate"
import { emptyRow, jsonBodyStats, type TextRow } from "@/lib/inference/row-text"

// CSV 로 들어온 표의 원본 파일. 줄이 손으로 바뀌면 보낼 것과 달라지므로 지운다.
function useCsvSlot() {
  const [csv, setCsv] = useState<CsvFileInfo | null>(null)
  // CSV 칸 안의 파일 정보를 되돌릴 때 올린다(칸을 새로 그린다).
  const [csvKey, setCsvKey] = useState(0)
  const dropCsv = useCallback(() => {
    setCsv(null)
    setCsvKey((k) => k + 1)
  }, [])
  return { csv, csvKey, setCsv, dropCsv }
}

// JSON 탭의 글과 읽기 오류. 글을 고치면 오류는 지운다.
function useJsonSlot() {
  const [jsonText, setText] = useState("[]")
  const [jsonError, setJsonError] = useState<string | null>(null)
  const setJsonText = useCallback((t: string) => {
    setText(t)
    setJsonError(null)
  }, [])
  return { jsonText, jsonError, setJsonText, setJsonError }
}

// 작업대의 입력 상태 한 묶음: 표 줄 · CSV 로 읽은 파일 · JSON 글 · 파일 칸. 탭을 오가면 표 ↔ JSON 글이 서로 옮겨진다.
export function useInputState(inputs: InputField[]) {
  const [rows, setRows] = useState<TextRow[]>(() => [emptyRow(inputs)])
  const [tab, setTab] = useState<InputTab>("table")
  const { jsonText, jsonError, setJsonText, setJsonError } = useJsonSlot()
  const [submitted, setSubmitted] = useState(false)
  const { csv, csvKey, setCsv, dropCsv } = useCsvSlot()
  const [files, setFiles] = useState<Record<string, File | null>>({})

  const checked = useMemo(() => checkRows(inputs, rows), [inputs, rows])
  // JSON 탭은 진행 알림마다 다시 그려진다. 글자가 바뀔 때만 읽고 세도록 묶어 둔다.
  const jsonStats = useMemo(() => (tab === "json" ? jsonBodyStats(jsonText) : null), [tab, jsonText])

  // 표에서 손으로 고친 줄 · 예시 자료 · JSON 에서 가져온 줄. 읽어 둔 CSV 파일은 더 이상 보낼 것과 같지 않다.
  const editRows = useCallback(
    (next: TextRow[]) => {
      setRows(next)
      if (csv) dropCsv()
    },
    [csv, dropCsv],
  )
  // CSV 칸이 읽어 넣은 줄. 파일 정보는 이어서 알린다(줄이 바뀌면 파일 정보를 지우므로 순서가 이래야 남는다).
  const loadRows = useCallback((next: TextRow[]) => {
    setRows(next)
    setCsv(null)
  }, [])

  const switchTab = (next: InputTab) => {
    const e = switchEffect(inputs, tab, next, rows, jsonText)
    if (e.jsonText !== undefined) setJsonText(e.jsonText)
    if (e.rows) {
      setRows(e.rows)
      dropCsv()
    }
    setTab(next)
  }

  const clear = () => {
    setRows([emptyRow(inputs)])
    setJsonText("[]")
    setSubmitted(false)
    setFiles({})
    dropCsv()
  }

  return {
    rows, tab, jsonText, jsonError, submitted, csv, csvKey, files, checked, jsonStats,
    editRows, loadRows, switchTab, clear, setCsv, setSubmitted, setJsonText, setJsonError,
    setFile: (name: string, file: File | null) => setFiles((prev) => ({ ...prev, [name]: file })),
  }
}

export type InputState = ReturnType<typeof useInputState>
