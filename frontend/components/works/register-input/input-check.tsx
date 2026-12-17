"use client"

import { AlertTriangle, CheckCircle2, Info } from "lucide-react"

import { TermBubble } from "@/components/ui/term-tip"
import { cn } from "@/lib/utils"
import { CLOSING_LINE, LEVEL_TIP, type InputTruth, type Level, type TruthRow } from "@/lib/register/input-truth"

const BADGE: Record<Level, string> = {
  기준: "bg-primary/10 text-primary",
  모델: "bg-muted text-muted-foreground",
  데이터: "bg-muted text-muted-foreground",
}

/** 머리글 · 줄 배지에 보이는 글. 기준 말고는 AAS 에 맞대 보는 쪽이라 「비교」 로 쓴다(줄 배지의 「모델」 은 모델 파일에만 있는 입력). */
const HEAD_BADGE: Record<Level, string> = { 기준: "기준", 모델: "비교", 데이터: "비교" }

function LevelBadge({ level, text }: { level: Level; text?: string }) {
  return (
    <span data-level={level} className={cn("rounded px-1.5 py-0.5 text-xs font-semibold", BADGE[level])}>
      {text ?? level}
    </span>
  )
}

/** 칸 하나: 있음(✓) · 없음(—) · 읽지 못함(·). */
function Mark({ has, children }: { has: boolean | null; children?: React.ReactNode }) {
  if (has === null) {
    return (
      <span data-cell="unknown" className="text-muted-foreground">
        ·<span className="sr-only"> 읽지 못함</span>
      </span>
    )
  }
  return (
    <span data-cell={has ? "yes" : "no"} className={cn("font-semibold", has ? "text-success" : "text-muted-foreground")}>
      {has ? "✓" : "—"}
      <span className="sr-only">{has ? " 있음" : " 없음"}</span>
      {children}
    </span>
  )
}

function Detail({ row }: { row: TruthRow }) {
  const bits = [row.meaning, row.unit && `단위 ${row.unit}`, row.range && `범위 ${row.range}`].filter(Boolean)
  if (row.role === "target") return <span className="text-[13px] text-muted-foreground">모델이 내는 값 — 입력이 아니에요</span>
  if (bits.length === 0) return row.aas ? null : <span className="text-[13px] text-muted-foreground">의미 · 단위 모름</span>
  return <span className="text-[13px] text-muted-foreground">{bits.join(" · ")}</span>
}

function Cell({ children }: { children: React.ReactNode }) {
  return <td className="px-3 py-2 text-center align-top">{children}</td>
}

function Head({ label, level, tip }: { label: string; level: Level; tip: { term: string; body: string } }) {
  return (
    <th scope="col" className="px-3 py-2 text-center text-sm font-semibold">
      <span className="inline-flex items-center gap-1">
        {label}
        <LevelBadge level={level} text={HEAD_BADGE[level]} />
        <TermBubble {...tip} />
      </span>
    </th>
  )
}

/** 입력 맞대기: 어긋남 줄(경고는 노랑) 아래에 맺음 말 한 줄, 그 아래 이름 · AAS(기준) · 모델 파일 · 데이터셋을 한 표로. */
export function InputCheck({ truth }: { truth: InputTruth }) {
  const { rows, issues, notes, compared, basis } = truth
  const where = [compared.model && "모델 파일", compared.dataset && "데이터셋 파일"].filter(Boolean).join(" · ")
  return (
    <section aria-label="입력 맞대기" data-input-check={issues.length ? "issues" : "clean"} data-input-basis={basis} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 md:p-5">
      <h4 className="text-base font-semibold">입력 맞대기 (Input check)</h4>

      {issues.length ? (
        <ul aria-label="어긋난 것" className="flex flex-col gap-1.5">
          {issues.map((issue) => (
            <li
              key={issue.kind + issue.names.join("|")}
              data-issue={issue.kind}
              data-severity={issue.severity}
              className={cn("flex items-start gap-2 rounded-lg px-3 py-2 text-sm leading-relaxed", issue.severity === "경고" ? "border border-warning/60 bg-warning/10 font-medium" : "bg-muted/50 text-muted-foreground")}
            >
              {issue.severity === "경고" ? <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-warning-foreground" /> : <Info aria-hidden className="mt-0.5 size-4 shrink-0" />}
              <span>
                <span className="mr-1.5 font-semibold">{issue.severity}</span>
                {issue.text}
              </span>
            </li>
          ))}
        </ul>
      ) : basis === "aas" && where ? (
        <p data-input-clean className="flex items-center gap-2 text-sm font-medium text-success">
          <CheckCircle2 aria-hidden className="size-4 shrink-0" />
          AAS 기준으로 맞대 본 곳({where})에서 어긋난 것이 없어요
        </p>
      ) : (
        <p data-input-empty className="text-sm text-muted-foreground">
          {basis === "aas" ? "AAS 에 맞대 볼 모델 파일 · 데이터셋 파일을 아직 읽지 못했어요" : "맞대 볼 입력이 아직 없어요"}
        </p>
      )}
      {issues.length ? (
        <p data-input-closing className="text-sm leading-relaxed text-muted-foreground">
          {CLOSING_LINE}
        </p>
      ) : null}
      {notes.map((note) => (
        <p key={note} data-input-note className="text-sm leading-relaxed text-muted-foreground">
          {note}
        </p>
      ))}

      {rows.some((r) => r.role === "input") ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className="px-3 py-2 text-left text-sm font-semibold">
                  이름
                </th>
                <Head label="AAS" level="기준" tip={LEVEL_TIP.기준} />
                <Head label="모델 파일" level="모델" tip={LEVEL_TIP.모델} />
                <Head label="데이터셋" level="데이터" tip={LEVEL_TIP.데이터} />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((row) => (
                <tr key={`${row.role}:${row.name}`} data-row={row.role} data-flag={row.flag ?? undefined}>
                  <td className="px-3 py-2 align-top">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium">{row.name}</span>
                      {row.role === "target" ? <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-semibold text-muted-foreground">출력</span> : <LevelBadge level={row.level} />}
                    </span>
                    <Detail row={row} />
                  </td>
                  <Cell>
                    <Mark has={row.aas} />
                    {row.flag === "target-in-inputs" ? <span className="block text-xs font-semibold text-warning-foreground">입력에도 적힘</span> : null}
                  </Cell>
                  <Cell>
                    <Mark has={row.model}>{row.modelName ? <span className="block text-xs font-normal text-muted-foreground">≈ {row.modelName}</span> : null}</Mark>
                  </Cell>
                  <Cell>
                    <Mark has={row.dataset} />
                  </Cell>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  )
}
