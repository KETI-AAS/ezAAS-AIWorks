import { clockOf, logLines, TRAIN_LOG_NOTE } from "@/lib/training/log-lines"
import type { TrainRunReport } from "@/lib/deploy-engine/client"

// 학습 로그 칸. 엔진 보고의 상태 바뀜 줄을 시각 순으로 보인다. 학습 출력(stdout)이 아니라는 말이 항상 함께 붙는다.
export function TrainLog({ report }: { report: TrainRunReport }) {
  const lines = logLines(report)
  return (
    <section className="flex flex-col gap-1" data-testid="train-log">
      <h4 className="text-sm font-semibold">진행 기록</h4>
      <p className="text-xs text-muted-foreground" data-testid="train-log-note">
        {TRAIN_LOG_NOTE}
      </p>
      {lines.length === 0 ? (
        <p className="text-xs text-muted-foreground/70" data-testid="train-log-empty">
          아직 기록이 없습니다.
        </p>
      ) : (
        <ul className="flex max-h-48 flex-col gap-0.5 overflow-y-auto rounded-md border border-border bg-muted/30 p-2 font-mono text-xs" data-testid="train-log-lines">
          {lines.map((l, i) => (
            <li key={i}>
              {l.at ? <span className="text-muted-foreground">{clockOf(l.at)}</span> : null} {l.text}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
