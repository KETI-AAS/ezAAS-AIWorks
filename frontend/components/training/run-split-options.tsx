"use client"

import type { TrainAlgorithmList } from "@/lib/de/client"
import { splitMethodsOf } from "@/lib/training/choices"
import { splitMethodName } from "@/lib/training/korean-names"

import { RUN_INPUT, RunField, type RunFormProps } from "./run-field"

// 엔진 분할 방식 이름(코드 값). 화면에는 splitMethodName 의 한글만 나간다.
const TIME_BASED = "time_based"
const DEFAULT_METHODS = ["random"]

// 데이터 분할 차례의 나머지: 분할 방식 · (시간 순이면) 시간 열 · 난수 시드(접힘).
export function RunSplitOptions({ form, set, errors, disabled, list }: RunFormProps & { list: TrainAlgorithmList }) {
  const methods = splitMethodsOf(list)
  const options = methods ?? DEFAULT_METHODS
  const showTime = (methods?.includes(TIME_BASED) ?? false) && form.splitMethod === TIME_BASED
  return (
    <div className="flex flex-col gap-4 px-5 py-5" data-testid="train-split-options">
      <RunField label="분할 방식 (Split strategy)" errorKey="split_method" error={errors.split_method} hint="무작위로 섞을지, 시간 순으로 자를지입니다. 시간에 따라 바뀌는 데이터면 시간 순을 고르세요.">
        <select className={RUN_INPUT} data-testid="train-split-method" aria-label="분할 방식 (Split strategy)" disabled={disabled} value={form.splitMethod} onChange={(e) => set({ splitMethod: e.target.value })}>
          {options.map((m) => (
            <option key={m} value={m}>
              {splitMethodName(m)}
            </option>
          ))}
        </select>
        {methods === null && (
          <p className="text-xs text-muted-foreground" data-testid="train-split-methods-missing">
            분할 방식 목록을 불러오지 못해 기본값(무작위)으로 진행합니다.
          </p>
        )}
      </RunField>
      {showTime && (
        <RunField label="시간 열 (Time column)" errorKey="time_column" error={errors.time_column} hint="시간 순일 때 기준이 되는 열 이름입니다. 시간 순이면 꼭 적습니다.">
          <input className={RUN_INPUT} data-testid="train-time-column" aria-label="시간 열 (Time column)" disabled={disabled} value={form.timeColumn} onChange={(e) => set({ timeColumn: e.target.value })} />
        </RunField>
      )}
      {/* 오류가 접힘 안에 숨지 않게, 걸리면 펼친다. */}
      <details data-testid="train-seed-more" open={errors.seed ? true : undefined}>
        <summary className="cursor-pointer text-sm font-medium">난수 시드 (Random seed) — {form.seed.trim() === "" ? "엔진이 정함" : form.seed}</summary>
        <div className="mt-3">
          <RunField label="난수 시드 (Random seed)" errorKey="seed" error={errors.seed} hint="같은 숫자면 같은 행으로 나뉩니다. 앞 학습과 비교하려면 바꾸지 마세요.">
            <input className={RUN_INPUT} data-testid="train-seed" aria-label="난수 시드 (Random seed)" disabled={disabled} value={form.seed} onChange={(e) => set({ seed: e.target.value })} />
          </RunField>
        </div>
      </details>
    </div>
  )
}
