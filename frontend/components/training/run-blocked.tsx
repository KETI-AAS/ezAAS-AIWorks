"use client"

import Link from "next/link"

import { Button } from "@/components/ui/button"
import type { Blocked } from "@/lib/training/blocked-reason"

// 「학습 시작」 곁의 한 묶음: 왜 꺼졌는지 · 무엇을 하면 되는지 · 갈 곳.
export function RunBlocked({ blocked, onStep1 }: { blocked: Blocked; onStep1: () => void }) {
  const toStep1 = blocked.go === "step1"
  const toRegister = blocked.go === "register"
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-sm" role="status" data-testid="train-blocked-reason">
      <p className="font-medium" data-testid="train-blocked-text">
        {blocked.text}
      </p>
      <p className="text-muted-foreground" data-testid="train-blocked-fix">
        {blocked.fix}
      </p>
      {toStep1 && (
        <div>
          <Button type="button" variant="outline" size="sm" data-testid="train-blocked-step1" onClick={onStep1}>
            1단계로 가기
          </Button>
        </div>
      )}
      {toRegister && (
        <Link href="/register" className="underline" data-testid="train-blocked-register">
          자산 등록으로 가기
        </Link>
      )}
    </div>
  )
}
