"use client"

import { ArrowRight, Brain, Rocket } from "lucide-react"
import Link from "next/link"

import { useInferenceReadiness } from "@/hooks/use-inference-readiness"
import { catalogModelVersion } from "@/lib/registry/catalog-ids"
import { deployEntryHref, trainHref } from "@/lib/registry/model-links"
import { cn } from "@/lib/utils"

// 목록 줄 · 상세의 「추론해보기」 와 「이 모델로 학습」 단추(0143). 가는 곳은 이미 있는 주소 둘이다:
//   추론해보기 → /models/<번호>/deploy (추론 작업대) · 학습 → /training/start (학습 일곱 단계의 첫 화면)
//   「이 모델로 학습」 은 그 모델 버전을 고른 채로 연다(0168, 학습 시작 주소의 model 인자는 model-links 의 trainHref). 견본 모델 · 데이터셋은 인자 없이.
// 추론이 준비되지 않은 모델은 까닭과 함께 꺼진다 — 판정은 지금 화면이 쓰는 읽기 그대로다(서버 페이지가 준 값 또는 /api/inference-readiness).
export const TRAIN_HREF = "/training/start"
export const deployHref = (modelId: string) => deployEntryHref(modelId)
/** 학습 단추의 주소. 진짜 모델 줄(reg-N)이면 그 버전을 고른 채로, 아니면 인자 없이. */
export const trainLinkFor = (trainModelId?: string): string => {
  const v = trainModelId === undefined ? null : catalogModelVersion(trainModelId)
  return v === null ? TRAIN_HREF : trainHref(v)
}

export type InferState = "ready" | "not_ready" | "checking"

export type InferView = { state: InferState; reason: string | null }

/** 훅의 답(불러오기 전 · 후)을 단추 상태로 옮긴다. 불러오기 전에는 「확인 중」 이라 눌러지지 않는다. */
export function inferViewOf(loaded: boolean, r: { ready: boolean; reason: string | null }): InferView {
  if (!loaded) return { state: "checking", reason: "추론 가능 여부 확인 중" }
  return r.ready ? { state: "ready", reason: null } : { state: "not_ready", reason: r.reason ?? "추론 준비가 안 된 모델입니다" }
}

const buttonBase =
  "inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors"
const primaryOn = "bg-primary text-primary-foreground hover:bg-primary/90"
const offClass = "cursor-not-allowed border border-border bg-muted text-muted-foreground"

/** 추론해보기 단추 한 개. 켜지면 링크, 꺼지면 같은 글의 꺼진 칸(까닭은 title · 보조 글). */
export function InferButton({
  modelId,
  view,
  className,
  tone = "primary",
}: {
  modelId: string
  view: InferView
  className?: string
  tone?: "primary" | "outline"
}) {
  const on = view.state === "ready"
  const content = (
    <>
      <Rocket className="size-4" />
      추론해보기
    </>
  )
  if (on) {
    return (
      <Link
        href={deployHref(modelId)}
        data-testid="infer-link"
        data-state="ready"
        className={cn(
          buttonBase,
          tone === "primary" ? primaryOn : "border border-primary/40 bg-card text-primary hover:bg-secondary",
          className,
        )}
      >
        {content}
      </Link>
    )
  }
  return (
    <span
      role="link"
      aria-disabled="true"
      data-testid="infer-link"
      data-state={view.state}
      title={view.reason ?? undefined}
      className={cn(buttonBase, offClass, className)}
    >
      {content}
    </span>
  )
}

/** 목록 줄(모델 카드 아래)의 추론해보기. 판정은 /api/inference-readiness 를 같이 쓴다. */
export function InferLink({ modelId }: { modelId: string }) {
  const readiness = useInferenceReadiness()
  const view = inferViewOf(readiness.loaded, readiness.readinessOf(modelId))
  return <InferButton modelId={modelId} view={view} tone="outline" className="w-full py-2" />
}

export type NextActionsProps = {
  /** 한 줄 제목 */
  title: string
  description?: string
  /** 추론해보기를 걸 모델. 없으면(연결된 모델이 없는 데이터셋) 추론 단추를 내지 않는다. */
  modelId?: string
  /** 「이 모델로 학습」 이 미리 고를 모델 줄 번호(reg-N). 없으면 학습 시작 화면을 인자 없이 연다(데이터셋 · 견본 모델). */
  trainModelId?: string
  /** 서버 페이지가 이미 판정한 값(모델 상세). 없으면 /api/inference-readiness 로 묻는다. */
  inference?: InferView
  trainLabel: string
}

/** 보이기만 하는 부분(시험이 직접 그린다). */
export function NextActionsView({
  title,
  description,
  modelId,
  trainModelId,
  view,
  trainLabel,
}: Omit<NextActionsProps, "inference"> & { view: InferView }) {
  return (
    <section
      aria-label="다음 할 일"
      data-testid="next-actions"
      className="flex flex-col gap-4 rounded-2xl border border-border bg-secondary/60 px-6 py-5 md:flex-row md:items-center md:justify-between md:px-8"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-sm font-medium text-muted-foreground">다음 할 일</p>
        <p className="text-lg font-semibold text-balance">{title}</p>
        {description ? <p className="text-sm leading-relaxed text-muted-foreground text-pretty">{description}</p> : null}
        {modelId && view.state !== "ready" && view.reason ? (
          <p className="text-sm text-muted-foreground" data-testid="infer-reason">
            추론해보기가 꺼진 까닭 — {view.reason}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <Link
          href={trainLinkFor(trainModelId)}
          data-testid="train-link"
          className={cn(buttonBase, "border border-primary/40 bg-card text-primary hover:bg-secondary")}
        >
          <Brain className="size-4" />
          {trainLabel}
          <ArrowRight className="size-4" />
        </Link>
        {modelId ? <InferButton modelId={modelId} view={view} /> : null}
      </div>
    </section>
  )
}

/** 상세 아래 「다음 할 일」 띠. 서버가 준 판정이 있으면 그것을, 없으면 훅으로 묻는다. */
export function NextActions({ inference, ...rest }: NextActionsProps) {
  const readiness = useInferenceReadiness()
  const view = inference ?? inferViewOf(readiness.loaded, readiness.readinessOf(rest.modelId ?? ""))
  return <NextActionsView {...rest} view={view} />
}
