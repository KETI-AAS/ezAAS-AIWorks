import type { CompareView } from "@/lib/training/compare"
import { compareLines, type CompareLine } from "@/lib/training/compare-view-text"

const BETTER_CLASS: Record<CompareLine["better"], string> = {
  좋아짐: "text-emerald-600 dark:text-emerald-400",
  나빠짐: "text-red-600 dark:text-red-400",
  같음: "text-muted-foreground",
}

function BarRow({ width, text, color }: { width: number; text: string; color: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
        <span className={`block h-full rounded-full ${color}`} style={{ width: `${width}%` }} />
      </span>
      <span className="w-24 shrink-0 text-right font-mono text-xs tabular-nums text-foreground">{text}</span>
    </div>
  )
}

// 비율 지표(0 ~ 1)는 막대 둘, 회귀 오차처럼 눈금이 없으면 숫자 줄. 숫자는 반올림하지 않는다.
function CompareItem({ line }: { line: CompareLine }) {
  const bars = line.beforeWidth !== null && line.afterWidth !== null
  return (
    <li className="flex flex-col gap-2" data-testid={`train-compare-${line.name}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">
          {line.label} <span className="text-xs font-normal text-muted-foreground">({line.direction})</span>
        </span>
        <span className={`font-mono text-xs font-semibold ${BETTER_CLASS[line.better]}`} data-testid={`train-compare-better-${line.name}`}>
          {line.diffText} · {line.better}
        </span>
      </div>
      {bars ? (
        <div className="flex flex-col gap-1.5">
          <BarRow width={line.beforeWidth ?? 0} text={line.beforeText} color="bg-muted-foreground/40" />
          <BarRow width={line.afterWidth ?? 0} text={line.afterText} color="bg-primary" />
        </div>
      ) : (
        <div className="flex gap-6 text-sm">
          <span>
            <span className="text-xs text-muted-foreground">앞 학습 </span>
            <span className="font-mono tabular-nums">{line.beforeText}</span>
          </span>
          <span>
            <span className="text-xs text-muted-foreground">이번 학습 </span>
            <span className="font-mono tabular-nums">{line.afterText}</span>
          </span>
        </div>
      )}
    </li>
  )
}

// 「성능 비교」 몸통. 앞 학습과 같은 조건일 때만 줄이 나오고, 아니면 까닭 한 줄.
export function ResultCompare({ view, loading }: { view: CompareView | null; loading: boolean }) {
  if (view === null) {
    return <p className="text-sm text-muted-foreground">{loading ? "앞 학습을 찾는 중…" : "이번 학습이 끝나면 앞 학습과 맞대어 봅니다."}</p>
  }
  if (view.kind === "none") {
    return (
      <p className="text-sm text-muted-foreground" data-testid="train-compare-none">
        비교할 수 없음 — {view.reason}
      </p>
    )
  }
  return (
    <>
      {view.ratioScale && (
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-muted-foreground/40" />
            앞 학습
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-primary" />
            이번 학습
          </span>
        </div>
      )}
      <ul className="flex flex-col gap-4" data-testid="train-compare-rows" data-scale={view.ratioScale ? "ratio" : "plain"}>
        {compareLines(view.rows, view.ratioScale).map((l) => (
          <CompareItem key={l.name} line={l} />
        ))}
      </ul>
    </>
  )
}
