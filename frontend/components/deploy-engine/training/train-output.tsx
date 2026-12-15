"use client"

import { OutputLinesView } from "@/components/deploy-engine/jobs/output-lines-view"
import { useTrainOutput, type TrainOutputView } from "@/hooks/use-train-output"

// 첫 줄 전 글. 도는 동안(idle · live)은 준비 중이라고 말한다 — 엔진이 준비 단계 줄을 곧 쓰고, 학습 프로그램 줄은
// 컨테이너가 뜬 뒤에 온다(12-08 사람 스택 실측: 컨테이너 시작까지 57초).
export function emptyText(phase: TrainOutputView["phase"]): string {
  if (phase === "loading") return "출력 줄을 읽는 중…"
  if (phase === "expired") return "보존 기간이 지나 줄이 지워졌습니다"
  if (phase === "done") return "프로그램이 남긴 출력 줄이 없습니다."
  return "학습 준비 중입니다. 준비 단계 줄이 곧 나오고, 학습 프로그램 줄은 보통 1분 안에 이어집니다."
}

// 「프로그램 출력」 칸. 학습 프로그램이 찍은 줄(원문 그대로)을 고정 높이 안에서 보인다.
// 맨 아래를 보고 있을 때만 새 줄을 따라 내려간다.
// 도는 동안은 펼치고, 끝나면(finished) 접어 둔다. 접어도 같은 칸이라 줄을 다시 읽지 않고, 사람이 다시 펼 수 있다.
export function TrainOutput({ jobId, finished }: { jobId: number; finished: boolean }) {
  const { lines, dropped, truncated, phase, error } = useTrainOutput(jobId)

  return (
    <details open={!finished} className="min-w-0" data-testid="train-output" data-phase={phase}>
      <summary className="cursor-pointer text-sm font-semibold">
        프로그램 출력
        {lines.length > 0 && (
          <span className="ml-2 text-xs font-normal text-muted-foreground" data-testid="train-output-count">
            {lines.length}줄{truncated && dropped > 0 ? ` · 가운데 ${dropped}줄 생략` : ""}
          </span>
        )}
      </summary>
      <div className="mt-1 flex min-w-0 flex-col gap-1">
        <p className="text-xs text-muted-foreground">학습 프로그램이 찍은 줄 그대로이고, 흐린 줄은 엔진이 적은 준비 단계입니다. 비밀번호 꼴은 가려지고, 끝난 뒤 30일까지 남습니다.</p>
        {error && (
          <p className="text-xs text-destructive" role="status" data-testid="train-output-error">
            출력 줄을 읽지 못했습니다. {error}
          </p>
        )}
        {lines.length === 0 ? (
          <p className="text-xs text-muted-foreground/70" data-testid="train-output-empty">
            {emptyText(phase)}
          </p>
        ) : (
          <OutputLinesView lines={lines} dropped={dropped} testIdPrefix="train-output" ariaLabel="프로그램 출력 줄" />
        )}
      </div>
    </details>
  )
}
