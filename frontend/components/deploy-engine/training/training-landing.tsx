"use client"

import { useRouter } from "next/navigation"
import {
  ArrowRight,
  BarChart3,
  Brain,
  CheckCircle2,
  Cpu,
  Database,
  Factory,
  FileSpreadsheet,
  Play,
  Users,
} from "lucide-react"

import { Button } from "@/components/ui/button"

const heroBadges = [
  "코딩 없이 데이터 학습 가능",
  "AAS 기반 데이터 연계",
  "실제 데이터로 성능 검증",
]

const heroMetrics = [
  { label: "Accuracy", value: "0.931" },
  { label: "Precision", value: "0.928" },
  { label: "Recall", value: "0.921" },
]

const audiences = [
  {
    icon: Factory,
    title: "제조 현장 실무자",
    description: "전문 지식 없이도 내 데이터를 활용해 AI 모델을 학습하고 싶은 분",
  },
  {
    icon: Database,
    title: "데이터 담당자",
    description: "다양한 형식의 레거시 데이터를 모델에 맞게 전처리하고 연결하고 싶은 분",
  },
  {
    icon: Cpu,
    title: "AI 모델 활용자",
    description: "보유한 AI 모델을 실제 현장 데이터로 재학습하여 성능을 개선하고 싶은 분",
  },
  {
    icon: Users,
    title: "PoC/연구자",
    description: "데이터-모델 연계를 빠르게 검증하고 실험해보고 싶은 분",
  },
]

const previews = [
  { step: "1", title: "내 데이터 업로드", render: <UploadPreview /> },
  { step: "2", title: "자동 전처리", render: <PreprocessingPreview /> },
  { step: "3", title: "모델 학습 및 성능 확인", render: <TrainingPreview /> },
]

export function TrainingLanding() {
  const router = useRouter()

  const start = () => router.push("/training/start")

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-16 px-4 py-8 md:px-8 md:py-12">
      {/* Hero */}
      <section className="grid items-center gap-10 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <p className="signal-eyebrow">AI TRAINING</p>
          <h1 className="text-balance text-4xl font-bold leading-tight tracking-tight md:text-5xl">
            내 데이터를 AI 모델에,
            <br />
            <span className="signal-text-gradient">더 쉽고 빠르게.</span>
          </h1>
          <p className="max-w-xl text-pretty text-base leading-7 text-muted-foreground">
            보유한 제조 현장의 레거시 데이터를 등록된 AI 모델과 연결하여 데이터 전처리부터 추가
            학습, 성능 확인까지 한 번에 진행할 수 있습니다.
          </p>
          <ul className="flex flex-wrap gap-2.5">
            {heroBadges.map((badge) => (
              <li
                key={badge}
                className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3.5 py-2 text-sm font-medium"
              >
                <CheckCircle2 className="size-4 text-primary" />
                {badge}
              </li>
            ))}
          </ul>
        </div>

        <HeroIllustration />
      </section>

      {/* Audiences */}
      <section className="flex flex-col gap-6">
        <h2 className="text-xl font-semibold tracking-tight md:text-2xl">이런 분들께 추천합니다</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {audiences.map((item) => {
            const Icon = item.icon
            return (
              <div
                key={item.title}
                className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-6 transition-colors hover:border-primary/30"
              >
                <span className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Icon className="size-5" />
                </span>
                <div className="flex flex-col gap-1.5">
                  <h3 className="text-base font-semibold">{item.title}</h3>
                  <p className="text-sm leading-6 text-muted-foreground">{item.description}</p>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* Preview */}
      <section className="flex flex-col gap-6 rounded-3xl bg-primary/5 p-6 md:p-10">
        <div className="flex flex-col gap-1.5">
          <h2 className="text-xl font-semibold tracking-tight md:text-2xl">실제 화면 미리보기</h2>
          <p className="text-sm leading-6 text-muted-foreground">
            내 데이터 업로드부터 자동 전처리, 모델 학습 및 성능 확인까지 예시 화면으로 살펴보세요.
          </p>
        </div>
        <div className="grid gap-5 lg:grid-cols-3">
          {previews.map(({ step, title, render }, index) => (
            <div key={step} className="relative flex min-w-0 flex-col gap-3">
              <div className="relative flex min-h-60 flex-1 flex-col rounded-2xl border border-border bg-card p-4 shadow-sm">
                {render}
                {index < previews.length - 1 && (
                  <ArrowRight aria-hidden data-preview-connector className="absolute top-1/2 -right-[18px] z-10 hidden size-4 -translate-y-1/2 text-primary/50 lg:block" />
                )}
              </div>
              <h3 className="flex items-center gap-2.5 text-sm font-semibold">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{step}</span>
                {title}
              </h3>
              {index < previews.length - 1 && (
                <ArrowRight aria-hidden className="mx-auto size-4 rotate-90 text-primary/50 lg:hidden" />
              )}
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="flex flex-col items-center gap-4 pb-4 text-center">
        <Button
          size="lg"
          onClick={start}
          className="h-14 gap-3 rounded-2xl px-10 text-base font-semibold"
        >
          <Play className="size-5 fill-current" />
          내 데이터로 학습시켜보기
          <ArrowRight className="size-5" />
        </Button>
        <p className="text-sm text-muted-foreground">
          지금 바로 데이터를 업로드하고 AI 모델 학습을 시작해보세요.
        </p>
      </section>
    </div>
  )
}

function HeroIllustration() {
  return (
    <div className="flex items-center justify-center gap-3 rounded-3xl border border-border bg-gradient-to-b from-primary/5 to-transparent p-5 md:gap-4 md:p-8">
      {/* Your Data */}
      <IllustrationNode label="내 데이터">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <FileSpreadsheet className="size-7" />
        </span>
        <span className="rounded-md bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-foreground">
          CSV
        </span>
      </IllustrationNode>

      <ArrowRight className="size-5 shrink-0 text-primary/60" />

      {/* AI Training */}
      <div className="flex flex-col items-center gap-2">
        <span className="flex size-20 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/25">
          <Brain className="size-9" />
        </span>
        <span className="text-xs font-semibold text-primary">AI Training</span>
      </div>

      <ArrowRight className="size-5 shrink-0 text-primary/60" />

      {/* Trained Model */}
      <div className="flex flex-col items-center gap-2">
        <IllustrationNode label="향상된 모델">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <BarChart3 className="size-7" />
          </span>
        </IllustrationNode>
        <div className="flex flex-col gap-1 rounded-xl border border-border bg-card px-3 py-2 shadow-sm">
          {heroMetrics.map((metric) => (
            <div key={metric.label} className="flex items-center justify-between gap-4 text-[11px]">
              <span className="text-muted-foreground">{metric.label}</span>
              <span className="font-semibold tabular-nums">{metric.value}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function IllustrationNode({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div className="flex flex-col items-center gap-1.5">{children}</div>
    </div>
  )
}

const exampleRows = [
  ["2.1", "155.1", "31.2"],
  ["2.3", "156.4", "32.0"],
  ["2.2", "155.7", "31.6"],
]

function UploadPreview() {
  return (
    <div className="flex flex-col gap-3 text-xs">
      <div className="flex items-center gap-2.5 rounded-xl border border-border bg-muted/30 p-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <FileSpreadsheet aria-hidden className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="truncate font-semibold">process_sample.csv</p>
          <p className="mt-0.5 text-muted-foreground">240행 · 3열</p>
        </div>
        <span className="ml-auto shrink-0 font-medium text-emerald-700">업로드 완료</span>
      </div>
      <div className="overflow-hidden rounded-lg border border-border">
        <table className="w-full text-right tabular-nums">
          <caption className="sr-only">업로드 데이터의 처음 3행</caption>
          <thead className="bg-muted/60 text-muted-foreground">
            <tr>
              {["압력", "온도 (°F)", "측정값"].map((label) => (
                <th key={label} scope="col" className="px-2 py-2 font-medium">{label}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {exampleRows.map((row) => (
              <tr key={row[0]}>{row.map((value) => <td key={value} className="px-2 py-2">{value}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-muted-foreground">처음 3행 미리보기</p>
    </div>
  )
}

function PreprocessingPreview() {
  return (
    <div className="flex flex-col gap-3 text-xs">
      <div className="flex items-center gap-2 font-semibold">
        <CheckCircle2 aria-hidden className="size-4 text-emerald-600" />
        모델 입력 검증 완료
        <span className="ml-auto font-normal text-muted-foreground">238행 준비</span>
      </div>
      <dl className="divide-y divide-border rounded-lg border border-border">
        {[
          ["열 이름 맞추기", "압력 → pressure"],
          ["온도 단위 변환", "155.1 °F → 68.4 °C"],
          ["결측치 처리", "측정값이 없는 2행 제외"],
        ].map(([label, value]) => (
          <div key={label} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-2.5 py-2.5">
            <dt className="font-medium">{label}</dt>
            <dd className="font-medium tabular-nums text-primary">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-muted-foreground">모델의 입력 열·단위 조건과 일치</p>
    </div>
  )
}

function TrainingPreview() {
  return (
    <div className="flex flex-col gap-3 text-xs">
      <div className="flex items-center gap-2 font-semibold">
        <CheckCircle2 aria-hidden className="size-4 text-emerald-600" />
        CatBoost 회귀 학습 완료
        <span className="ml-auto font-normal text-muted-foreground">검증 48행</span>
      </div>
      <dl className="grid grid-cols-2 divide-x divide-border overflow-hidden rounded-lg border border-border bg-primary/5">
        {[["결정계수 (R²)", "0.92"], ["평균 절대 오차", "0.38"]].map(([label, value]) => (
          <div key={label} className="px-2.5 py-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums text-primary">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/50 px-2.5 py-2 tabular-nums">
        <span>실제값 <strong>31.2</strong></span>
        <ArrowRight aria-hidden className="size-3 text-muted-foreground" />
        <span>예측값 <strong>31.5</strong></span>
      </div>
    </div>
  )
}
