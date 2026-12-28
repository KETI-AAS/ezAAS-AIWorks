import { ArrowRight, ArrowRightLeft, Boxes, Database, Gauge, Target } from "lucide-react"
import Image from "next/image"
import Link from "next/link"

import { SetCurrentModel } from "@/components/works/set-current-model"
import { PairContextSection } from "@/components/works/pair-context-section"
import { MetricHelp } from "@/components/works/metric-help"
import { KeyValueRow, TEXT } from "@/components/registry-engine/registry/detail-text"
import { StatusTag } from "@/components/works/ver2-primitives"
import type { AssetPair } from "@/lib/works/ver2-registry-data"
import { taskLabel, USE_CASES } from "@/lib/works/plain"
import { inferenceReason, type InferenceEntry } from "@/lib/inference/readiness-reason"
import { NO_METRIC, type AssetPair as LivePair } from "@/lib/registry-data"
import { datasetLabelNames } from "@/lib/registry/dataset-labels"

const VALIDATION_KO = { Validated: "검증 완료", Warnings: "확인 필요", Unvalidated: "검증 전" } as const
const ACCESS_KO = { Public: "누구나 사용", Restricted: "사내 한정", Private: "비공개" } as const

const METRIC_LABEL: Record<string, string> = {
  accuracy: "Accuracy", precision: "Precision", recall: "Recall", f1: "F1", roc_auc: "ROC-AUC", auc: "AUC",
  r2: "R²", rmse: "RMSE", mse: "MSE", mae: "MAE", mape: "MAPE", "mape(%)": "MAPE(%)",
}
// 0~1 비율 지표는 어댑터가 % 값으로 바꿔 둔다(lib/registry/catalog-adapter.ts). 대표 지표와 같은 0~1 소수 셋째 자리로 되돌려 보인다.
const PERCENT_METRICS = new Set(["accuracy", "precision", "recall", "f1", "roc_auc", "auc"])

/** 실제로 측정된 지표만: 대표 지표 하나 + 그 모델의 나머지 지표. 값이 없는 지표는 넣지 않는다. */
function measuredMetrics(pair: AssetPair | LivePair): { label: string; value: string }[] {
  const rest = pair.model.metrics
    .filter((m) => Number.isFinite(m.value))
    .map((m) => {
      const name = m.name.toLowerCase()
      return { label: METRIC_LABEL[name] ?? m.name, value: PERCENT_METRICS.has(name) ? (m.value / 100).toFixed(3) : String(Number(m.value.toPrecision(4))) }
    })
    .filter((m) => m.label !== pair.metric.label)
  return pair.metric.value === NO_METRIC ? rest : [pair.metric, ...rest]
}

const Fact = KeyValueRow

// help: 성능 지표 칸만 (?) 설명을 단다(모델 역할 · Framework 같은 정보 칸에는 달지 않는다)
function Metric({ label, value, accent = false, help = false, helpAlign = "start" }: { label: string; value: string; accent?: boolean; help?: boolean; helpAlign?: "start" | "end" }) {
  return (
    <div className={accent ? "rounded-xl border border-primary/30 bg-primary/5 px-4 py-3" : "rounded-xl border border-border bg-card px-4 py-3"}>
      <div className={`flex items-center gap-1.5 ${TEXT.key}`}>
        <span>{label}</span>
        {help && <MetricHelp label={label} align={helpAlign} />}
      </div>
      <p className={accent ? "mt-1 text-xl font-bold tabular-nums text-primary" : "mt-1 text-xl font-semibold tabular-nums"}>{value}</p>
    </div>
  )
}

export function PairDetailView({ pair, inference, environment, purpose }: {
  pair: AssetPair | LivePair; inference?: InferenceEntry; environment?: string | null; purpose?: string | null
}) {
  const { model, dataset } = pair
  const input = model.inputs[0]
  const useCase = inference ? undefined : USE_CASES.find(({ task }) => task === model.task)
  const performanceMetrics = measuredMetrics(pair)
  // 전체 라벨 수(입력 열 + 목표 변수, 열 정보가 없으면 클래스 수) — 모델 · 데이터셋 상세와 같은 규칙
  const labelCount = datasetLabelNames(dataset).length || dataset.classCount
  // 출력 결과는 AAS Outputs 설명 글에서 열 이름을 뗀 것(「A1523: Etching rate」 → 「Etching rate」)
  const outputNotes = "outputDescriptions" in model ? model.outputDescriptions ?? [] : []
  const outputResult = (outputNotes.length ? outputNotes.join(" / ") : model.output) || "—"
  const inputOutput = useCase
    ? `${useCase.inputKind} → ${useCase.outputKind}`
    : `${input?.type ?? model.input} → ${outputResult}`
  const unavailableReason = inference ? inferenceReason(inference) : null
  const trainingHref = `${inference ? "/training/start" : "/training"}?model=${encodeURIComponent(model.id)}`

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-4 py-8 md:px-8">
      <SetCurrentModel modelId={model.id} />
      <header className="rounded-2xl border border-primary/20 bg-card p-6 shadow-sm md:p-8">
        <nav aria-label="위치" className="text-sm font-medium text-primary"><Link href="/pairs" className="hover:underline">AI 학습 조합</Link></nav>
        <div className="mt-3 flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div className="flex min-w-0 flex-col gap-3">
            <h1 className="text-3xl font-bold tracking-tight text-balance md:text-4xl">
              <span className="text-primary">{dataset.name}</span>{" "}
              <span className="whitespace-nowrap">데이터셋으로 학습한</span>{" "}
              <span className="text-primary">{model.name}</span> 모델
            </h1>
            <p className="max-w-3xl text-[15px] leading-relaxed text-muted-foreground">학습 데이터, 모델 성능과 입출력 정보를 한눈에 확인하세요.</p>
            <div className="flex flex-wrap gap-2">
              <span className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-1 text-[13px] font-medium text-primary">{VALIDATION_KO[pair.validation]}</span>
              <StatusTag tone="neutral">{ACCESS_KO[pair.access]}</StatusTag>
            </div>
          </div>
          {unavailableReason ? (
            <p className="text-sm text-muted-foreground">{unavailableReason}</p>
          ) : (
            <Link href={`/models/${model.id}/deploy`} className="inline-flex shrink-0 items-center justify-center gap-2 self-start rounded-lg bg-primary px-5 py-3 text-[15px] font-semibold text-primary-foreground hover:bg-primary/90 md:self-auto">추론하기 <ArrowRight aria-hidden className="size-4" /></Link>
          )}
        </div>
      </header>

      <section aria-label="주요 정보" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric label="모델 역할" value={taskLabel(pair.task)} />
        <Metric label="Framework" value={model.framework} />
        <Metric label="Model Version" value={model.version} />
        <Metric label={pair.metric.label} value={pair.metric.value} accent help={pair.metric.value !== NO_METRIC} helpAlign="end" />
      </section>

      <section aria-labelledby="pair-assets-title" className="rounded-2xl border border-primary/15 bg-card p-5 md:p-6">
        <h2 id="pair-assets-title" className="mb-4 flex items-center gap-2 text-lg font-semibold"><span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary"><ArrowRightLeft aria-hidden className="size-4" /></span> 연결된 자산</h2>
        <div className="grid items-stretch gap-3 lg:grid-cols-[1fr_auto_1fr]">
          <Link href={`/datasets/${dataset.id}`} className="flex min-w-0 items-center gap-4 rounded-xl border border-border bg-card p-3 transition-colors hover:border-primary/35">
            <Image src={dataset.image || "/placeholder.svg"} alt="" width={88} height={88} className="size-20 shrink-0 rounded-lg object-cover" />
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 text-sm font-medium text-primary"><Database aria-hidden className="size-4" /> AI Dataset</span>
              <span className="mt-1 block font-semibold leading-snug">{dataset.name}</span>
              <span className="mt-1 block text-sm text-muted-foreground">{dataset.totalSamples}건{labelCount ? ` · 라벨 ${labelCount}개` : ""}</span>
            </span>
          </Link>
          <span className="flex items-center justify-center gap-1 px-3 text-sm font-medium text-muted-foreground">학습 <ArrowRight aria-hidden className="size-4 max-lg:rotate-90" /></span>
          <Link href={`/models/${model.id}`} className="flex min-w-0 items-center gap-4 rounded-xl border border-primary/25 bg-card p-3 transition-colors hover:border-primary/50">
            <Image src={model.image || "/placeholder.svg"} alt="" width={88} height={88} className="size-20 shrink-0 rounded-lg object-cover" />
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 text-sm font-medium text-primary"><Boxes aria-hidden className="size-4" /> AI Model</span>
              <span className="mt-1 block font-semibold leading-snug">{model.name}</span>
              <span className="mt-1 block text-sm text-muted-foreground">{inputOutput}</span>
            </span>
          </Link>
        </div>
      </section>

      <PairContextSection environment={environment} purpose={purpose} />

      <section aria-labelledby="details-title" className="flex flex-col gap-4">
        <h2 id="details-title" className="text-xl font-semibold">세부 사항</h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-border bg-card p-5 md:p-6">
            <h3 className="flex items-center gap-2 text-base font-semibold"><span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary"><Target aria-hidden className="size-4" /></span> 기본 정보</h3>
            <p className={`mt-3 ${TEXT.body}`}>{pair.description}</p>
            <dl className="mt-4 border-t border-border">
              <Fact label="데이터셋" value={dataset.name} />
              <Fact label="모델" value={model.name} />
              <Fact label="모델 역할" value={taskLabel(pair.task)} />
              <Fact label="검증 상태" value={VALIDATION_KO[pair.validation]} />
            </dl>
          </div>
          <div className="rounded-2xl border border-border bg-card p-5 md:p-6">
            <h3 className="flex items-center gap-2 text-base font-semibold"><span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary"><Gauge aria-hidden className="size-4" /></span> 학습 및 성능 요약</h3>
            {performanceMetrics.length > 0 ? (
              <div className="mt-4 grid grid-cols-2 gap-2">
                {performanceMetrics.map((metric, index) => <Metric key={metric.label} label={metric.label} value={metric.value} accent={index === 0} help helpAlign={index % 2 ? "end" : "start"} />)}
              </div>
            ) : (
              <p className={`mt-4 ${TEXT.note}`}>측정된 성능 수치가 없습니다.</p>
            )}
            {model.hyperparameters.length > 0 ? (
              <dl className="mt-4 border-t border-border pt-1">
                {model.hyperparameters.slice(0, 4).map((item) => <Fact key={item.label} label={item.label} value={item.value} />)}
              </dl>
            ) : null}
          </div>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-border bg-card p-5 md:p-6">
            <h3 className="flex items-center gap-2 text-base font-semibold"><span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary"><Database aria-hidden className="size-4" /></span> 데이터셋 요약</h3>
            <dl className="mt-3">
              <Fact label="데이터 종류" value={dataset.dataType} />
              <Fact label="전체 샘플" value={`${dataset.totalSamples}건`} />
              <Fact label="라벨 수" value={labelCount ? `${labelCount}개` : "—"} />
              <Fact label="파일 형식" value={dataset.storage.fileType} />
              <Fact label="생성일" value={dataset.createdAt} />
            </dl>
          </div>
          <div className="rounded-2xl border border-border bg-card p-5 md:p-6">
            <h3 className="flex items-center gap-2 text-base font-semibold"><span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary"><ArrowRightLeft aria-hidden className="size-4" /></span> 입출력 요약</h3>
            <div className="mt-3 grid gap-5 sm:grid-cols-2">
              <div className="min-w-0">
                <p className="mb-2 border-l-2 border-primary pl-3 text-sm font-semibold text-primary">입력</p>
                <dl><Fact label="형태" value={input?.type ?? model.input} /><Fact label="항목 수" value={model.inputs.length ? `${model.inputs.length}개` : "—"} /></dl>
              </div>
              <div className="min-w-0">
                <p className="mb-2 border-l-2 border-primary pl-3 text-sm font-semibold text-primary">출력</p>
                {/* 출력 「형태」는 AAS Outputs 에 칸이 없어 뺐다. 항목 수는 맨 아래 */}
                <dl><Fact label="결과" value={outputResult} /><Fact label="항목 수" value={model.outputs.length ? `${model.outputs.length}개` : "—"} /></dl>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section aria-label="다음 할 일" className="flex flex-col gap-5 rounded-2xl border border-primary/20 bg-card p-6 md:flex-row md:items-center md:justify-between md:p-8">
        <div>
          <p className="text-sm font-semibold text-primary">다음 할 일</p>
          <h2 className="mt-1 text-xl font-bold">{unavailableReason ? "내 데이터로 추가 학습" : "이 Asset Pair로 바로 추론해 보세요"}</h2>
          {!unavailableReason && <p className="mt-1 text-[15px] text-muted-foreground">{model.name}에 데이터를 넣고 결과를 확인할 수 있어요.</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link href={trainingHref} className="rounded-lg px-4 py-2.5 text-[15px] font-medium text-primary hover:underline">내 데이터로 추가 학습</Link>
          {!unavailableReason && <Link href={`/models/${model.id}/deploy`} className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-3 text-[15px] font-semibold text-primary-foreground hover:bg-primary/90">추론 해보기 <ArrowRight aria-hidden className="size-4" /></Link>}
        </div>
      </section>
    </div>
  )
}
