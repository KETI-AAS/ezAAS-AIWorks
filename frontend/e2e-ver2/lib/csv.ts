// 받은 CSV 읽기와 기대 파일 맞대기. 값은 화면 표(반올림)가 아니라 받은 파일로 본다.
import type { Download, Page } from "@playwright/test"
import fs from "node:fs"
import path from "node:path"

import { FIXTURES } from "./data"

export type Csv = { headers: string[]; rows: string[][] }

export function parseCsv(text: string): Csv {
  const out: string[][] = []
  let row: string[] = []
  let cell = ""
  let quoted = false
  const body = text.replace(/^\uFEFF/, "")
  for (let i = 0; i < body.length; i++) {
    const c = body[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (body[i + 1] === '"') cell += body[++i]
      else quoted = false
    } else if (c === '"') quoted = true
    else if (c === ",") {
      row.push(cell)
      cell = ""
    } else if (c === "\n") {
      out.push([...row, cell])
      row = []
      cell = ""
    } else if (c !== "\r") cell += c
  }
  if (cell !== "" || row.length) out.push([...row, cell])
  return { headers: out[0] ?? [], rows: out.slice(1) }
}

export async function downloadOf(page: Page, press: () => Promise<void>): Promise<Download> {
  const [download] = await Promise.all([page.waitForEvent("download"), press()])
  return download
}

export async function readDownloadCsv(download: Download): Promise<Csv> {
  return parseCsv(fs.readFileSync(await download.path(), "utf8"))
}

export function column(csv: Csv, name: string): string[] {
  const at = csv.headers.indexOf(name)
  if (at < 0) throw new Error(`열 「${name}」 이 없다: ${csv.headers.join(" · ")}`)
  return csv.rows.map((r) => r[at])
}

export type Expected = { probability: number; label: number }

export function expectedOf(name: "in-ref" | "in-changed" | "in-big10000"): Expected[] {
  const csv = parseCsv(fs.readFileSync(path.join(FIXTURES, "expected", `${name}.csv`), "utf8"))
  const p = column(csv, "probability")
  return column(csv, "machine_failure").map((v, i) => ({ probability: Number(p[i]), label: Number(v) }))
}

/** 받은 결과 CSV → 기대와 같은 꼴. 화면은 작은 수를 지수 없이 적으므로 글이 아니라 수로 맞댄다. */
export function predictionsOf(csv: Csv): Expected[] {
  const p = column(csv, "예측 probability")
  return column(csv, "예측 machine_failure").map((v, i) => ({ probability: Number(p[i]), label: Number(v) }))
}
