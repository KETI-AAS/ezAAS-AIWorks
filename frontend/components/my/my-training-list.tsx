// 내 학습 이력의 그림. 상태를 갖지 않는다 — 읽는 일은 my-training-history.tsx.
import Link from "next/link"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { MyTrainRow } from "@/lib/jobs/my-training"

export type MyTrainError = { code: string; message: string }

/** 「2026-01-02 03:04」(보는 사람의 시각). 없거나 읽을 수 없으면 「—」. */
export function timeText(at: string | null): string {
  const d = at ? new Date(at) : null
  if (!d || Number.isNaN(d.getTime())) return "—"
  const two = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`
}

const errorTitle = (code: string) => (code === "my.actor_unknown" ? "사용자를 알 수 없습니다" : "학습 이력을 읽지 못했습니다")

export function MyTrainingList({
  rows,
  nextBefore,
  loading,
  error,
  onMore,
  onRetry,
}: {
  /** null = 아직 한 번도 읽지 못함(빈 목록과 다르다). */
  rows: MyTrainRow[] | null
  nextBefore: string | null
  loading: boolean
  error: MyTrainError | null
  onMore: () => void
  onRetry: () => void
}) {
  return (
    <div className="flex flex-col gap-4">
      {rows && rows.length === 0 && !nextBefore && <p className="text-muted-foreground">아직 시작한 학습이 없습니다.</p>}
      {rows && rows.length > 0 && (
        <ul aria-label="내 학습 이력" className="flex flex-col gap-3">
          {rows.map((r) => (
            <li key={r.jobId} className="relative rounded-xl border bg-card p-4 hover:bg-muted/50">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/training/runs/${r.jobId}`} className="font-semibold after:absolute after:inset-0">
                  학습 작업 {r.jobId}
                </Link>
                <Badge variant={r.status === "failed" ? "destructive" : r.status === "completed" ? "default" : "secondary"}>{r.statusLabel}</Badge>
              </div>
              <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                <Item label="바탕 모델" value={r.baseName} />
                <Item label="데이터" value={r.datasetName} />
                <Item
                  label="만든 모델"
                  value={
                    r.produced === "unread" ? (
                      "못 읽음"
                    ) : r.produced ? (
                      <Link href={r.produced.href} className="relative z-10 text-primary underline underline-offset-4">
                        {r.produced.label}
                      </Link>
                    ) : (
                      "—"
                    )
                  }
                />
                <Item label="만든 때" value={timeText(r.createdAt)} />
                <Item label="끝난 때" value={timeText(r.finishedAt)} />
              </dl>
            </li>
          ))}
        </ul>
      )}
      {loading && <p className="text-muted-foreground">불러오는 중…</p>}
      {error && (
        <Alert variant="destructive">
          <AlertTitle>{errorTitle(error.code)}</AlertTitle>
          <AlertDescription>
            {error.message}
            <Button variant="outline" size="sm" className="mt-2" onClick={onRetry}>
              다시 읽기
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {!loading && !error && nextBefore && (
        <Button variant="outline" className="self-center" onClick={onMore}>
          더 보기
        </Button>
      )}
    </div>
  )
}

function Item({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex gap-2">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{value}</dd>
    </div>
  )
}
