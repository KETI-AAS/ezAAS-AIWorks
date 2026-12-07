"use client"

import { metricsFor } from "@/lib/training/choices"
import type { TrainAlgorithmList } from "@/lib/de/client"
import { metricName } from "@/lib/training/korean-names"
import type { LockedContract } from "@/lib/training/train-contract"

import { RUN_INPUT, RunField, SectionHead, type RunFormProps } from "./run-field"

// ③ 평가 지표 · 합격 임계값: 무엇으로 잴지 · 넘어야 할 선. 임계값을 비우면 판정하지 않고 숫자만 낸다.
export function RunCriterion({ form, set, errors, disabled, locked, list }: RunFormProps & { locked: LockedContract; list: TrainAlgorithmList }) {
  const metrics = metricsFor(list, locked.problemType)
  return (
    <div className="px-5 py-5" data-testid="train-criterion">
      <SectionHead num="3" title="평가 지표 · 합격 임계값" hint="학습이 끝난 뒤 「잘 됐다」 를 무엇으로 재고, 어디부터 합격으로 볼지 정합니다." />
      {metrics === null ? (
        <p className="text-xs leading-5 text-muted-foreground" data-testid="train-metrics-missing">
          평가 지표 목록을 불러오지 못해 합격 임계값을 적을 수 없습니다. 비워 두면 숫자만 냅니다.
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          <RunField label="평가 지표 (Metric)" errorKey="metric" error={errors.metric} hint={`${metricName(form.metric).hint} ${metricName(form.metric).better} 좋음.`}>
            <select className={RUN_INPUT} data-testid="train-metric" aria-label="평가 지표 (Metric)" disabled={disabled} value={form.metric} onChange={(e) => set({ metric: e.target.value })}>
              {metrics.map((m) => (
                <option key={m.name} value={m.name}>
                  {metricName(m.name).label}
                </option>
              ))}
            </select>
          </RunField>
          <RunField label="합격 임계값 (Threshold)" errorKey="threshold" error={errors.threshold} hint="평가 지표가 넘어야 할 선입니다. 비우면 판정하지 않고 숫자만 냅니다.">
            <input className={RUN_INPUT} data-testid="train-threshold" aria-label="합격 임계값 (Threshold)" inputMode="decimal" placeholder="비우면 판정 안 함" disabled={disabled} value={form.threshold} onChange={(e) => set({ threshold: e.target.value })} />
          </RunField>
          <p className="text-xs leading-5 text-amber-700 dark:text-amber-400">미달이면 새 모델을 만들지 않고 7단계 등록이 꺼집니다.</p>
        </div>
      )}
    </div>
  )
}
