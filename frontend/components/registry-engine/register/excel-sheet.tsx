"use client"

// 데이터셋 칸에 온 엑셀(카드 0366): 고른 시트를 CSV 파일로 한 번 바꿔, 아래 길(열 읽기 · 묶음 · 올리기)에 CSV 와 똑같이 넘긴다.
// 읽는 규칙은 lib/register/excel-table. 여기는 언제 읽고 무엇을 보이는지만 안다.
import { useEffect, useState } from "react"

import { excelCsvFile, isExcelName, readExcel, type ExcelRead } from "@/lib/register/excel-table"

export type ExcelView = { sheets: string[]; sheet: number; /** null 이면 읽는 중 */ read: ExcelRead | null }

export type TableFile = {
  /** 열을 읽고 서비스에 올릴 파일. CSV 면 고른 파일 그대로, 엑셀이면 바꾼 CSV. 바꾸는 중이면 null */
  table: File | null
  /** 엑셀을 표로 읽지 못한 까닭. 이때 table 은 고른 파일 그대로다 */
  error: string | null
  /** 엑셀일 때만 */
  excel: ExcelView | null
  chooseSheet: (sheet: number) => void
}

type Done = { of: File; sheet: number; read: ExcelRead; csv: File | null }

export function useTableFile(file: File | null): TableFile {
  const [ask, setAsk] = useState<{ of: File; sheet: number } | null>(null)
  const [done, setDone] = useState<Done | null>(null)
  const excel = !!file && isExcelName(file.name)
  const sheet = file && ask?.of === file ? ask.sheet : 0
  useEffect(() => {
    if (!file || !excel) return
    let alive = true
    void readExcel(file, sheet).then((read) => {
      if (alive) setDone({ of: file, sheet, read, csv: read.ok ? excelCsvFile(file.name, read) : null })
    })
    return () => {
      alive = false
    }
  }, [file, excel, sheet])

  const chooseSheet = (next: number) => {
    if (file) setAsk({ of: file, sheet: next })
  }
  if (!file || !excel) return { table: file, error: null, excel: null, chooseSheet }
  const known = done?.of === file ? done : null
  if (known?.sheet !== sheet) return { table: null, error: null, excel: { sheets: known?.read.sheets ?? [], sheet, read: null }, chooseSheet }
  const { read } = known
  return { table: known.csv ?? file, error: read.ok ? null : read.reason, excel: { sheets: read.sheets, sheet, read }, chooseSheet }
}

/** 데이터셋 파일 칸 아래: 읽은 시트 · 버린 줄 · 못 읽은 까닭 · (여럿이면) 시트 고르기. */
export function ExcelSheetLine({ excel, onChoose }: { excel: ExcelView | null; onChoose: (sheet: number) => void }) {
  if (!excel) return null
  const { read, sheets, sheet } = excel
  const text = !read
    ? "엑셀 파일을 읽고 있어요."
    : read.ok
      ? `엑셀 시트 〈${sheets[sheet]}〉에서 ${read.rows.length}행을 읽었어요.${read.dropped > 0 ? ` 제목 줄 위 ${read.dropped}줄은 뺐어요.` : ""} 등록할 때 이 시트만 CSV 파일로 바꿔 올려요.`
      : read.reason
  return (
    <div data-excel-sheet={!read ? "reading" : read.ok ? "ok" : "fail"} className="flex flex-col gap-2 text-sm md:col-span-2">
      <p role="status" className={read && !read.ok ? "text-destructive" : "text-muted-foreground"}>
        {text}
      </p>
      {sheets.length > 1 ? (
        <label className="flex flex-wrap items-center gap-2 font-semibold">
          시트
          <select value={sheet} onChange={(e) => onChoose(Number(e.target.value))} className="h-10 min-w-0 max-w-full rounded-lg border border-border bg-card px-3 text-[15px] font-medium">
            {sheets.map((name, i) => (
              <option key={name} value={i}>
                {name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
    </div>
  )
}
