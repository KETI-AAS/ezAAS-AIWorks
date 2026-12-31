/** 학습 2단계에서 고른 파일의 열 수 · 행 수 · 앞 5행. CSV 읽기는 표 추론과 같은 함수를 쓴다. */
import { parseCsv } from "@/lib/works/table-infer/csv"

export type FileRead =
  | { kind: "ok"; headers: string[]; rowCount: number; head: string[][] }
  | { kind: "unknown"; why: string }

export const MAX_READ_BYTES = 25 * 1024 * 1024
const HEAD_ROWS = 5

export function readText(text: string): FileRead {
  const { headers, rows } = parseCsv(text)
  if (headers.length === 0) return { kind: "unknown", why: "머리줄을 읽지 못했어요." }
  return { kind: "ok", headers, rowCount: rows.length, head: rows.slice(0, HEAD_ROWS) }
}

export async function readFile(file: Pick<File, "name" | "size" | "text">): Promise<FileRead> {
  if (!file.name.toLowerCase().endsWith(".csv")) return { kind: "unknown", why: "CSV 파일이 아니라서 열과 행을 세지 않았어요." }
  if (file.size > MAX_READ_BYTES) return { kind: "unknown", why: "25MB 보다 커서 브라우저에서 세지 않았어요." }
  try {
    return readText(await file.text())
  } catch {
    return { kind: "unknown", why: "파일을 읽지 못했어요." }
  }
}
