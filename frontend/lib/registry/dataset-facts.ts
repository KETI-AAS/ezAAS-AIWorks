// 등록된 데이터셋 상세에 보일 줄 만들기(0234). React 없음.
// 값은 두 곳에서 온다: 올린 파일(우리 저장소 · 파일에서 읽은 요약)과 AAS. 값이 없는 줄은 만들지 않는다. 두 값이 다르면 둘 다 보이고 어느 쪽이 맞는지는 말하지 않는다.
import { formatBytes } from "@/lib/inference/checks"
import { taskWord } from "@/lib/register/code-words"
import { SOURCE_WORDS } from "@/lib/register/field-names"
import { taskOf } from "@/lib/registry/catalog-adapter"
import type { CatalogDatasetDetail } from "@/lib/registry/catalog-types"
import type { VersionEntry } from "@/lib/registry-data"

export type Fact = { label: string; value: string }
export type Tile = Fact & { hint?: string }

const STORE_NAME = "Registry 저장소"
export const NO_STORED_FILE = "저장된 파일 없음"

const num = (n: number) => n.toLocaleString("ko-KR")
const day = (iso: string | null | undefined): string | null => (iso ? iso.slice(0, 10) : null)
const kind = (format: string) => (format === "other" ? "그 밖" : format.toUpperCase())
const rows = (list: [string, string | number | null | undefined][]): Fact[] =>
  list.flatMap(([label, v]) => (v === null || v === undefined || v === "" ? [] : [{ label, value: String(v) }]))

/** 파일에서 온 값이 있으면 그것을, 없으면 AAS 값을. 둘 다 있고 다르면 AAS 값을 곁에 적는다. */
function pick(label: string, file: string | null, aas: string | null): Tile[] {
  if (file !== null) return [{ label, value: file, hint: aas !== null && aas !== file ? `AAS 에는 ${aas}` : SOURCE_WORDS.datasetFile }]
  return aas !== null ? [{ label, value: aas, hint: SOURCE_WORDS.aas }] : []
}

/** 한 줄짜리 값(짝 상세): 파일 값이 있으면 출처를 붙이고 AAS 값이 다르면 곁에 적는다. 둘 다 없으면 「—」. */
function sourced(file: string | null, aas: string | null): string {
  if (file === null) return aas ?? "—"
  return `${file} (${SOURCE_WORDS.datasetFile})${aas !== null && aas !== file ? ` · AAS 에는 ${aas}` : ""}`
}

/** 짝 상세 「데이터셋 요약」의 건수 · 열 수 · 파일 형식. */
export function pairDatasetValues(d: Pick<CatalogDatasetDetail, "file_summary" | "records" | "columns" | "file_format"> | null): { records: string; columns: string; format: string } {
  const s = d?.file_summary
  const text = (n: number | null | undefined, unit = "") => (n === null || n === undefined ? null : `${num(n)}${unit}`)
  return {
    records: sourced(text(s?.rows, "건"), text(d?.records, "건")),
    columns: sourced(text(s?.columns), text(d?.columns)),
    format: sourced(s && s.format !== "other" ? kind(s.format) : null, d?.file_format ? kind(d.file_format) : null),
  }
}

export function datasetTiles(d: CatalogDatasetDetail): Tile[] {
  const file = d.stored_file
  const task = taskOf(d.task_type)
  const fileRows = d.file_summary?.rows
  const files = d.file_summary?.files
  return [
    ...(task === "기타" ? [] : [{ label: "태스크 (Task)", value: taskWord(task) }]),
    ...pick("라벨 수 (Classes)", d.file_summary?.labels ? num(d.file_summary.labels.counts.length) : null, d.label_classes.length ? num(d.label_classes.length) : null),
    ...pick("전체 건수 (Records)", fileRows != null ? num(fileRows) : null, d.records !== null ? num(d.records) : null),
    ...(files ? [{ label: "파일 수 (Files)", value: num(files.count), hint: SOURCE_WORDS.datasetFile }] : []),
    ...pick("파일 형식 (Format)", file ? kind(file.format) : null, d.file_format ? kind(d.file_format) : null),
    ...pick("파일 크기 (Size)", file?.size_bytes != null ? formatBytes(file.size_bytes) : null, d.file_size_bytes !== null ? formatBytes(d.file_size_bytes) : null),
    { label: "저장 위치 (Storage)", value: file ? STORE_NAME : NO_STORED_FILE },
  ]
}

export const basicFacts = (d: CatalogDatasetDetail, name: string): Fact[] =>
  rows([
    ["이름 (Name)", name],
    ["버전 (Version)", d.version?.version],
    ["만든 날", day(d.created_at)],
    ["라이선스 (License)", d.license ?? d.source_license],
    ["타깃 열 (Target)", d.target],
    ["열 수 (Columns)", d.file_summary?.columns ?? d.columns],
  ])

export const storageFacts = (d: CatalogDatasetDetail): Fact[] =>
  rows([
    ["저장 위치 (Storage)", d.stored_file ? STORE_NAME : NO_STORED_FILE],
    ["저장 경로 (Path)", d.stored_file?.uri],
    ["파일 이름 (File)", d.stored_file?.name],
    ["파일 형식 (Format)", d.stored_file ? kind(d.stored_file.format) : null],
    ["파일 크기 (Size)", d.stored_file?.size_bytes != null ? formatBytes(d.stored_file.size_bytes) : null],
    ["AAS 에 적힌 위치", d.aas_storage],
  ])

export type SourceGroup = { title: string; facts: Fact[] }

/** 출처 탭의 묶음. 줄이 하나도 없는 묶음은 빠진다. */
export function sourceGroups(d: CatalogDatasetDetail): SourceGroup[] {
  return [
    { title: "올린 기록", facts: rows([["처음 올린 날", day(d.stored_file?.uploaded_at)], ["파일 이름 (File)", d.stored_file?.name]]) },
    {
      title: "AAS 에 적힌 출처",
      facts: rows([["출처 (Source)", d.source], ["원본 라이선스", d.source_license], ["원본 버전", d.source_version], ["저작자 표시", d.attribution], ["제품 식별자 (Product URI)", d.product_aas_identifier]]),
    },
    { title: "담당자 정보", facts: rows([["부서", d.contact.RoleOfContact], ["담당자", d.contact.NameOfContact], ["이메일", d.contact.Email]]) },
    { title: "수집 조건", facts: rows(Object.entries(d.boundary ?? {})) },
  ].filter((g) => g.facts.length > 0)
}

export const versionEntries = (d: CatalogDatasetDetail): VersionEntry[] =>
  d.versions.map((v) => {
    const count = v.file_rows ?? v.records
    const words = [v.file_name, v.file_size_bytes != null ? formatBytes(v.file_size_bytes) : null, count !== null ? `${num(count)}행` : null].filter(Boolean)
    return { version: v.version, date: day(v.created_at) ?? "—", author: "—", changes: words.join(" · ") || "—" }
  })
