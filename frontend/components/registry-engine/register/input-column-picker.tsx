"use client"

// 데이터셋 파일의 열 가운데 모델 입력으로 쓸 열을 고르는 칸(등록 2단계 · 모델 파일 하나로 올릴 때).
// 고른 열의 첫 줄이 기준 입력이 되고, 추론 · 학습의 입력 칸이 된다. 글 열은 고를 수 없다(실행 코드가 숫자만 받는다).
import { AlertCircle, ListChecks } from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import type { ColumnChoice } from "@/lib/register/bundle/input-columns"

type Props = {
  choices: readonly ColumnChoice[]
  picked: readonly string[]
  onChange: (picked: string[]) => void
  /** 맞히는 열 이름(목록에는 없고 안내에만 쓴다) */
  target: string
  /** 처음 값으로 되돌리기 */
  recommended: readonly string[]
  notes: readonly string[]
}

export function InputColumnPicker({ choices, picked, onChange, target, recommended, notes }: Props) {
  const pickedSet = new Set(picked)
  const texts = choices.filter((c) => !c.numeric)
  const numeric = choices.filter((c) => c.numeric).map((c) => c.name)

  function toggle(name: string, on: boolean) {
    // 파일 순서를 지킨다
    onChange(choices.map((c) => c.name).filter((n) => (n === name ? on : pickedSet.has(n))))
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border p-4" data-testid="input-column-picker">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-medium">
          <ListChecks className="size-4" />
          모델 입력 열 고르기
          <span className="text-muted-foreground">
            ({picked.length} / {choices.length})
          </span>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => onChange([...recommended])}>
            추천대로
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(numeric)}>
            숫자 열 전부
          </Button>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        고른 열의 첫 줄이 기준 입력이 되고, 추론 · 학습의 입력 칸이 됩니다.
        {target ? ` 맞히는 열(${target})은 자동으로 뺐습니다.` : ""} AAS 입력과 이름이 같은 숫자 열을 미리 골라 두었습니다.
      </p>

      <ul className="grid gap-1 sm:grid-cols-2">
        {choices.map((c) => {
          const id = `input-col-${c.name}`
          return (
            <li key={c.name} className="flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-muted/50">
              <Checkbox
                id={id}
                checked={pickedSet.has(c.name)}
                disabled={!c.numeric}
                onCheckedChange={(on) => toggle(c.name, on === true)}
                aria-describedby={`${id}-hint`}
              />
              <Label htmlFor={id} className="min-w-0 flex-1 cursor-pointer font-normal">
                <span className="truncate font-mono text-xs">{c.name}</span>
              </Label>
              <span id={`${id}-hint`} className="flex shrink-0 items-center gap-1">
                {c.inAas && <Badge variant="secondary">AAS 입력</Badge>}
                {!c.numeric && <Badge variant="outline">글 칸</Badge>}
                <span className="max-w-24 truncate text-xs text-muted-foreground" title={c.sample}>
                  {c.sample}
                </span>
              </span>
            </li>
          )
        })}
      </ul>

      {texts.length > 0 && (
        <p className="text-xs text-muted-foreground">
          글 칸 {texts.length}개({texts.map((c) => c.name).join(", ")})는 고를 수 없습니다 — 이 등록 길의 실행 코드는 숫자만 받습니다.
        </p>
      )}

      {picked.length === 0 && (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertTitle>입력 열을 하나 이상 골라 주세요</AlertTitle>
          <AlertDescription>고른 열이 없으면 기준 입력을 만들 수 없어 등록할 수 없습니다.</AlertDescription>
        </Alert>
      )}

      {picked.length > 0 && notes.length > 0 && (
        <Alert>
          <AlertCircle />
          <AlertTitle>AAS 입력과 다른 곳이 있습니다</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
            등록은 할 수 있습니다. 추론할 때는 고른 열 이름으로 값을 넣어야 합니다.
          </AlertDescription>
        </Alert>
      )}
    </div>
  )
}
