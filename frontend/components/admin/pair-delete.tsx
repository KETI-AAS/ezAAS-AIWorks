"use client"

import { useRouter } from "next/navigation"
import { useCallback, useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { AasRow } from "@/lib/admin/admin-rows"
import { countLines, deletePair, readDeletePlan, servingToSleep, sleepThenReadPlan, type DeletePlan } from "@/lib/admin/pair-delete"

type Step =
  | { kind: "loading" }
  | { kind: "preview"; plan: DeletePlan; notice?: string }
  | { kind: "confirm"; plan: DeletePlan }
  | { kind: "deleting"; plan: DeletePlan }
  | { kind: "sleeping" }
  | { kind: "done"; restoreFile: string; total: number }
  | { kind: "failed"; message: string }

/** 미리보기 창의 몸통. 막는 까닭이 있으면 그것을 먼저 보인다. */
export function DeletePreview({ plan, notice, onSleep }: { plan: DeletePlan; notice?: string; onSleep?: (ids: number[]) => void }) {
  const serving = servingToSleep(plan)
  return (
    <div className="flex flex-col gap-3 text-sm">
      {notice && (
        <p role="alert" className="text-destructive" data-testid="pair-delete-notice">
          {notice} 아래는 지금 다시 읽은 내용입니다.
        </p>
      )}
      {plan.blockers.length > 0 && (
        <ul className="flex flex-col gap-1 rounded-lg border border-destructive/50 px-3 py-2 text-destructive" data-testid="pair-delete-blockers">
          {plan.blockers.map((b) => (
            <li key={b.code} className="break-all">
              {b.message} ({b.items.join(", ")})
            </li>
          ))}
        </ul>
      )}
      {onSleep && serving.length > 0 && (
        <Button variant="outline" className="self-start" data-testid="pair-delete-sleep" onClick={() => onSleep(serving)}>
          서빙 끄기
        </Button>
      )}
      <ul className="flex max-h-60 flex-col divide-y divide-border overflow-y-auto" data-testid="pair-delete-counts">
        {countLines(plan.counts).map((c) => (
          <li key={c.table} className="flex justify-between gap-4 py-1">
            <span>{c.label}</span>
            <span className="tabular-nums text-muted-foreground">{c.count}행</span>
          </li>
        ))}
      </ul>
      <p className="font-medium">모두 {plan.total}행을 지웁니다.</p>
      {!plan.whole_pair && <p className="text-muted-foreground">이 모델에 다른 버전이 있어 마지막 버전만 지우고 AI 페어와 모델은 남깁니다.</p>}
      {plan.kept_dataset && <p className="text-muted-foreground">다른 곳이 쓰는 데이터셋은 남깁니다.</p>}
      <p className="text-muted-foreground">저장소의 파일은 지우지 않습니다. 지우기 전에 되살림 파일을 서버에 남깁니다.</p>
    </div>
  )
}

// 「삭제」 창: 미리보기 → 확인 → 한 번 더 확인 → 지우기. 부르는 쪽이 줄마다 새로 만든다(key).
export function PairDeleteDialog({ row, onClose }: { row: AasRow; onClose: () => void }) {
  const router = useRouter()
  const versionId = row.versionId as number
  const [step, setStep] = useState<Step>({ kind: "loading" })

  const load = useCallback(
    async (notice?: string) => {
      const r = await readDeletePlan(versionId)
      setStep(r.kind === "ok" ? { kind: "preview", plan: r.plan, notice } : { kind: "failed", message: r.message })
    },
    [versionId],
  )
  useEffect(() => {
    void load()
  }, [load])

  const open = useRef(true)
  useEffect(() => {
    open.current = true
    return () => {
      open.current = false
    }
  }, [])

  async function turnOff(ids: number[]) {
    setStep({ kind: "sleeping" })
    const r = await sleepThenReadPlan(versionId, ids, { alive: () => open.current })
    setStep(r.kind === "ok" ? { kind: "preview", plan: r.plan, notice: r.notice } : { kind: "failed", message: r.message })
  }

  async function run(plan: DeletePlan) {
    setStep({ kind: "deleting", plan })
    const r = await deletePair(versionId, plan.fingerprint)
    if (r.kind === "stale") return load(r.message)
    if (r.kind === "failed") return setStep({ kind: "failed", message: r.message })
    setStep({ kind: "done", restoreFile: r.restoreFile, total: r.total })
    router.refresh()
  }

  const busy = step.kind === "deleting"
  return (
    <Dialog open onOpenChange={(open) => (open || busy ? undefined : onClose())}>
      <DialogContent showCloseButton={false} data-testid="pair-delete-dialog">
        <DialogHeader>
          <DialogTitle className="break-all">AI 페어 삭제 — {row.name}</DialogTitle>
          <DialogDescription>AAS 버전 {row.version}</DialogDescription>
        </DialogHeader>
        {step.kind === "loading" && <p className="text-sm text-muted-foreground">지울 내용을 읽는 중입니다.</p>}
        {step.kind === "preview" && <DeletePreview plan={step.plan} notice={step.notice} onSleep={(ids) => void turnOff(ids)} />}
        {step.kind === "sleeping" && <p className="text-sm text-muted-foreground" data-testid="pair-delete-sleeping">서빙을 끄는 중입니다.</p>}
        {(step.kind === "confirm" || step.kind === "deleting") && (
          <p className="text-sm font-medium text-destructive" data-testid="pair-delete-confirm">
            정말 지울까요? {step.plan.total}행이 지워지고 화면에서는 되돌릴 수 없습니다.
          </p>
        )}
        {step.kind === "done" && (
          <p role="status" className="break-all text-sm" data-testid="pair-delete-done">
            {step.total}행을 지웠습니다. 같은 AAS 를 다시 등록할 수 있습니다. 되살림 파일: {step.restoreFile}
          </p>
        )}
        {step.kind === "failed" && (
          <p role="alert" className="text-sm text-destructive" data-testid="pair-delete-error">
            {step.message}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            {step.kind === "done" || step.kind === "failed" ? "닫기" : "취소"}
          </Button>
          {step.kind === "preview" && (
            <Button variant="destructive" disabled={step.plan.blockers.length > 0} onClick={() => setStep({ kind: "confirm", plan: step.plan })}>
              삭제
            </Button>
          )}
          {(step.kind === "confirm" || step.kind === "deleting") && (
            <Button variant="destructive" disabled={busy} onClick={() => void run(step.plan)}>
              {busy ? "지우는 중" : "지우기 확인"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
