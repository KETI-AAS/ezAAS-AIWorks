"use client"

// 데이터셋 칸에 온 엑셀(카드 0366): 고른 시트를 CSV 파일로 한 번 바꿔, 아래 길(열 읽기 · 묶음 · 올리기)에 CSV 와 똑같이 넘긴다.
// 읽는 규칙은 lib/register/excel-table. 여기는 언제 읽고 무엇을 보이는지만 안다.
import { useEffect, useState } from "react"

import { asUtf8Csv } from "@/lib/register/bundle/auto-input"
import { LABEL_READ_BYTES } from "@/lib/register/pcb-defaults"
import { excelCsvFile, isExcelName, readExcel, type ExcelRead } from "@/lib/register/excel-table"

export type ExcelView = { sheets: string[]; sheet: number; /** null 이면 읽는 중 */ read: ExcelRead | null }

export type TableFile = {
  /** 열을 읽고 서비스에 올릴 파일. CSV 면 고른 파일 그대로, 엑셀이면 바꾼 CSV. 바꾸는 중이면 null */
  table: File | null
  /** 엑셀을 표로 읽지 못한 까닭. 이때 table 은 고른 파일 그대로다 */
  error: string | null
  /** 한글 CSV(CP949)를 UTF-8 로 바꿔 table 에 담았다 */
  converted?: boolean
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

  const csv = !!file && file.name.toLowerCase().endsWith(".csv")
  const [utf8, setUtf8] = useState<{ of: File; table: File } | null>(null)
  useEffect(() => {
    if (!file || !csv) return
    let alive = true
    void asUtf8Csv(file, LABEL_READ_BYTES).then((table) => {
      if (alive) setUtf8({ of: file, table })
    })
    return () => {
      alive = false
    }
  }, [file, csv])

  const chooseSheet = (next: number) => {
    if (file) setAsk({ of: file, sheet: next })
  }
  if (file && csv) {
    const table = utf8?.of === file ? utf8.table : null // 글자 꼴을 보는 동안은 「읽는 중」
    return { table, error: null, converted: !!table && table !== file, excel: null, chooseSheet }
  }
  if (!file || !excel) return { table: file, error: null, excel: null, chooseSheet }
  const known = done?.of === file ? done : null
  if (known?.sheet !== sheet) return { table: null, error: null, excel: { sheets: known?.read.sheets ?? [], sheet, read: null }, chooseSheet }
  const { read } = known
  return { table: known.csv ?? file, error: read.ok ? null : read.reason, excel: { sheets: read.sheets, sheet, read }, chooseSheet }
}

const HEADERS_SHOWN = 6

/** 데이터셋 파일 칸 아래: 읽은 시트 · 버린 줄 · 제목 줄로 읽은 글 · 못 읽은 까닭 · (여럿이면) 시트 고르기.
 * mismatch: 읽은 열이 AAS 와 맞지 않는다. 엑셀에서는 제목 줄을 잘못 짚은 탓일 수 있어(빈 제목 칸 · 표 위의 머리글) 그 원인과 할 일을 말한다. */
export function ExcelSheetLine({ excel, mismatch = false, converted = false, told = false, onChoose }: { excel: ExcelView | null; mismatch?: boolean; converted?: boolean; /** 못 읽은 까닭을 파일 칸에서 이미 말했다 */ told?: boolean; onChoose: (sheet: number) => void }) {
  if (converted)
    return (
      <p role="status" data-csv-converted className="text-sm text-muted-foreground md:col-span-2">
        한글 CSV(CP949)라서 UTF-8 로 바꿔 읽었어요. 등록할 때 바꾼 파일을 올려요.
      </p>
    )
  if (!excel) return null
  const { read, sheets, sheet } = excel
  const text = !read
    ? "엑셀 파일을 읽고 있어요."
    : read.ok
      ? `엑셀 시트 〈${sheets[sheet]}〉에서 ${read.rows.length}행을 읽었어요.${read.dropped > 0 ? ` 제목 줄 위 ${read.dropped}줄은 뺐어요.` : ""} 등록할 때 이 시트만 CSV 파일로 바꿔 올려요.`
      : read.reason
  const names = read?.ok ? read.headers.slice(0, HEADERS_SHOWN).join(" · ") + (read.headers.length > HEADERS_SHOWN ? ` 외 ${read.headers.length - HEADERS_SHOWN}개` : "") : null
  return (
    <div data-excel-sheet={!read ? "reading" : read.ok ? "ok" : "fail"} className="flex flex-col gap-2 text-sm md:col-span-2">
      {told && read && !read.ok ? null : (
        <p role="status" className={read && !read.ok ? "text-destructive" : "text-muted-foreground"}>
          {text}
        </p>
      )}
      {names !== null ? (
        <p data-excel-headers={mismatch ? "doubt" : "ok"} className={mismatch ? "text-destructive" : "text-muted-foreground"}>
          제목 줄로 읽은 글: {names}
          {mismatch ? ". 이 글이 열 이름이 아니면 제목 줄을 잘못 찾은 거예요. 엑셀에서 이름이 빈 열에 이름을 적고, 표 위에 다른 글이 있으면 지운 뒤 다시 올려 주세요." : null}
        </p>
      ) : null}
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
