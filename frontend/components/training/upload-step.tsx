"use client"

import {
  ArrowLeft,
  ArrowRight,
  Check,
  Columns3,
  FileSpreadsheet,
  Rows3,
  Trash2,
  UploadCloud,
} from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { PREVIEW_ROWS, readUpload, type CsvPreview } from "@/lib/training/csv-summary"
import { cn } from "@/lib/utils"

export interface UploadedFile {
  name: string
  sizeLabel: string
  extension: string
  /** 올린 파일에서 읽은 값. 읽지 못했으면 null(「모름」 — 거짓 숫자를 넣지 않는다) */
  columnCount: number | null
  rowCount: number | null
  /** 파일을 읽는 중 */
  reading?: boolean
  /** 읽지 못한 까닭(화면에 한 줄로 보인다) */
  readNote?: string
  /** 올린 파일의 머리줄 + 앞 행(카드 0293). 읽는 중이거나 이 길이 넣지 않으면 없다 */
  preview?: CsvPreview
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

const ACCEPTED = [".csv", ".xlsx", ".xls"]

export function UploadStep({
  file,
  onFileChange,
  onBack,
  onNext,
}: {
  file: UploadedFile | null
  onFileChange: (file: UploadedFile | null) => void
  onBack: () => void
  onNext: () => void
}) {
  const [isDragging, setIsDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  // 파일을 읽는 동안 사람이 지우거나 다른 파일을 올리면 낡은 읽기를 멈추고 그 결과를 버린다
  const reading = useRef<AbortController | null>(null)
  const stopReading = () => {
    reading.current?.abort()
    reading.current = null
  }
  useEffect(() => stopReading, [])

  const processFile = async (raw: File) => {
    const lower = raw.name.toLowerCase()
    const ext = lower.slice(lower.lastIndexOf("."))
    if (!ACCEPTED.includes(ext)) {
      toast.error("CSV 또는 XLSX 파일만 업로드할 수 있습니다")
      return
    }
    stopReading()
    const mine = new AbortController()
    reading.current = mine
    const base = {
      name: raw.name,
      sizeLabel: formatBytes(raw.size),
      extension: ext.replace(".", "").toUpperCase(),
    }
    onFileChange({ ...base, columnCount: null, rowCount: null, reading: true })
    toast.success("데이터 업로드가 완료되었습니다")
    // 열 수 · 행 수는 올린 파일에서 읽는다. 읽지 못하면 숫자 대신 「모름」과 까닭을 보인다.
    const { summary, preview } = await readUpload(raw, mine.signal)
    if (mine.signal.aborted) return
    reading.current = null
    onFileChange(
      summary.ok
        ? { ...base, columnCount: summary.columnCount, rowCount: summary.rowCount, preview }
        : { ...base, columnCount: null, rowCount: null, readNote: summary.reason, preview },
    )
  }

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsDragging(false)
    const dropped = event.dataTransfer.files?.[0]
    if (dropped) processFile(dropped)
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-6 py-2">
        <div className="flex items-start gap-3">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
            2
          </span>
          <div>
            <h2 className="text-lg font-semibold">데이터 업로드</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              추가 학습에 사용할 데이터를 업로드하세요.
            </p>
          </div>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED.join(",")}
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) processFile(f)
            e.target.value = ""
          }}
        />

        {!file ? (
          <div
            role="button"
            tabIndex={0}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault()
                inputRef.current?.click()
              }
            }}
            onDragOver={(e) => {
              e.preventDefault()
              setIsDragging(true)
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-6 py-14 text-center transition-colors",
              isDragging
                ? "border-primary bg-primary/5"
                : "border-border bg-muted/30 hover:border-primary/50 hover:bg-primary/5",
            )}
          >
            <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
              <UploadCloud className="size-6" />
            </span>
            <div>
              <p className="font-medium">파일을 드래그하거나 클릭하여 업로드</p>
              <p className="mt-1 text-sm text-muted-foreground">
                CSV, XLSX 파일 지원 (최대 500MB)
              </p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3 rounded-xl border border-border p-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <FileSpreadsheet className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate text-sm font-medium">{file.name}</p>
                  <Check className="size-4 shrink-0 text-emerald-500" />
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {file.extension} 파일 · {file.sizeLabel}
                </p>
              </div>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="파일 삭제"
                onClick={() => {
                  stopReading()
                  onFileChange(null)
                }}
              >
                <Trash2 />
              </Button>
            </div>

            {/* Data summary */}
            <div className="flex flex-col gap-3 rounded-xl border border-border p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">데이터 요약</h3>
                <PreviewDialog file={file} />
              </div>
              <div className="grid grid-cols-3 divide-x divide-border text-center">
                <SummaryStat
                  icon={<FileSpreadsheet className="size-4" />}
                  label="확장자"
                  value={file.extension}
                />
                <SummaryStat
                  icon={<Columns3 className="size-4" />}
                  label="컬럼 수"
                  value={file.reading ? "읽는 중…" : file.columnCount === null ? "모름" : String(file.columnCount)}
                />
                <SummaryStat
                  icon={<Rows3 className="size-4" />}
                  label="행 수"
                  value={file.reading ? "읽는 중…" : file.rowCount === null ? "모름" : file.rowCount.toLocaleString()}
                />
              </div>
              {file.readNote && <p className="text-xs text-muted-foreground">{file.readNote}</p>}
            </div>
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-5 sm:flex-row sm:justify-between">
          <Button variant="outline" onClick={onBack}>
            <ArrowLeft />
            이전 단계
          </Button>
          <Button onClick={onNext} disabled={!file || file.reading}>
            다음: Semantic Mapping
            <ArrowRight />
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function SummaryStat({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode
  label: string
  value: string
}) {
  return (
    <div className="flex flex-col items-center gap-1 px-3">
      <span className="flex items-center gap-1.5 text-muted-foreground">
        {icon}
        <span className="text-xs">{label}</span>
      </span>
      <span className="font-mono text-lg font-semibold tabular-nums">
        {value}
      </span>
    </div>
  )
}

function PreviewDialog({ file }: { file: UploadedFile }) {
  // 올린 파일의 앞 행을 그대로 보인다. 읽는 중이거나 읽지 못했으면 표 대신 그 까닭(견본 줄을 대신 보이지 않는다 — 카드 0293)
  const preview = file.preview
  const note = file.reading
    ? "파일을 읽는 중입니다"
    : !preview
      ? "미리보기를 읽지 못했습니다"
      : !preview.ok
        ? preview.reason
        : preview.rows.length === 0
          ? "올린 파일에 머리줄만 있고 데이터 행이 없습니다"
          : null
  return (
    <Dialog>
      <DialogTrigger render={<Button size="sm" variant="outline" />}>
        미리보기
      </DialogTrigger>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>데이터 미리보기</DialogTitle>
          <DialogDescription>
            올린 파일의 머리줄과 앞 {PREVIEW_ROWS}개 행까지를 그대로 표시합니다.
          </DialogDescription>
        </DialogHeader>
        {note && <p className="text-sm text-muted-foreground" data-testid="upload-preview-note">{note}</p>}
        {preview?.ok && preview.columns.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[640px] text-sm" data-testid="upload-preview-table">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-left">
                  {preview.columns.map((col, colIndex) => (
                    <th
                      key={colIndex}
                      className="whitespace-nowrap px-3 py-2.5 font-mono text-xs font-medium text-muted-foreground"
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((row, rowIndex) => (
                  <tr key={rowIndex} className="border-b border-border last:border-0">
                    {preview.columns.map((_, cellIndex) => (
                      <td
                        key={cellIndex}
                        className="whitespace-nowrap px-3 py-2.5 font-mono text-xs tabular-nums text-foreground"
                      >
                        {row[cellIndex] ?? ""}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
