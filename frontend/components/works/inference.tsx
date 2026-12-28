"use client"

import { ArrowLeft } from "lucide-react"
import Link from "next/link"

import { ImageInference } from "@/components/works/inference-image"
import { SeriesInference } from "@/components/works/inference-series-direct"
import { TableWorkbench } from "@/components/works/inference-table/workbench"
import { KeyValues, TechDetails } from "@/components/works/primitives"
import { SetCurrentModel } from "@/components/works/set-current-model"
import { ReprepareButton } from "@/components/registry-engine/registry/reprepare-panel"
import type { InferencePageData } from "@/lib/data-source/contract"
import type { SourceKind } from "@/lib/data-source/fields"
import { inferenceView } from "@/lib/works/inference-entry"
import { laneOf } from "@/lib/works/inference-lane"
import { inputSpecOf } from "@/lib/works/io-schema"
import { runtimeEnvLine } from "@/lib/registry/runtime-view"
import { useCaseOf } from "@/lib/works/plain"
import { catalogModelVersion } from "@/lib/registry/catalog-ids"

function Notice({ title, body, error = false, children }: { title: string; body: string | null; error?: boolean; children?: React.ReactNode }) {
  return (
    <section className="flex flex-col items-start gap-3 rounded-2xl bg-card p-8 ring-1 ring-border">
      <h2 className="text-xl font-semibold">{title}</h2>
      {body ? <p className={error ? "text-[15px] text-destructive" : "text-[15px] text-muted-foreground"}>{body}</p> : null}
      {children}
      <Link href="/models" className="text-[15px] font-medium text-primary hover:underline">
        다른 AI 찾아보기
      </Link>
    </section>
  )
}

export function Inference({ model, dataset, entry, detailHref, demo, table, runtime, mode = "sample", jobId = null }: InferencePageData & { mode?: SourceKind; jobId?: number | null }) {
  const uc = useCaseOf(model.task)
  const lane = laneOf(model.dataType, table?.spec.modality)
  const spec = dataset ? inputSpecOf(model, dataset, lane, demo?.kind === "timeseries" ? demo.values.ranges : null) : null
  const view = inferenceView(entry)
  const tableLane = lane === "table" && table && !(view && !view.ready) ? table : null

  // 「다시 준비」 는 등록된 모델(판 번호를 아는 실제 출처)에만 있다.
  const versionId = mode === "real" ? catalogModelVersion(model.id) : null

  const body = () => {
    if (view && !view.ready)
      return (
        <Notice title="이 AI는 아직 추론할 수 없어요" body={view.reason} error>
          {versionId !== null ? <ReprepareButton key={versionId} versionId={versionId} /> : null}
        </Notice>
      )
    if (spec?.kind === "timeseries" && demo?.kind === "timeseries") return <SeriesInference key={model.id} model={model} spec={spec} demo={demo.values} />
    if (spec?.kind === "image" && dataset && demo?.kind === "image") return <ImageInference key={model.id} model={model} dataset={dataset} spec={spec} result={demo.result} />
    if (lane === "unsupported") return <Notice title="이 입력 종류의 추론 화면은 아직 없어요" body={`데이터 종류: ${model.dataType}`} />
    return <Notice title="이 AI의 추론 화면은 아직 없어요" body={null} />
  }

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-8 px-4 py-10 md:px-8">
      <SetCurrentModel modelId={model.id} />

      <header className="flex flex-col gap-5">
        {detailHref ? (
          <Link href={detailHref} className="inline-flex w-fit items-center gap-1.5 text-[15px] font-medium text-primary hover:underline">
            <ArrowLeft aria-hidden className="size-4" /> 모델 상세
          </Link>
        ) : null}
        <div className="flex flex-col gap-2">
          <p className="text-[15px] font-medium text-primary">추론 해보기 · {uc.problem}</p>
          <h1 className="text-3xl font-bold tracking-tight text-balance md:text-4xl">{model.name}</h1>
          <p className="text-lg text-muted-foreground">
            {spec?.kind === "timeseries"
              ? `센서 기록 ${spec.windowLength}줄을 넣으면 ${uc.outputKind}를 돌려줘요.`
              : lane === "table"
                ? "표로 값을 넣으면 줄마다 맞히는 값을 돌려줘요."
                : `${uc.inputKind}를 넣으면 ${uc.outputKind}를 돌려줘요.`}
          </p>
        </div>
      </header>

      {tableLane ? (
        <TableWorkbench key={`${model.id}:${jobId ?? ""}`} model={model} table={tableLane} mode={mode} jobId={jobId} target={dataset?.target ?? null} />
      ) : (
        body()
      )}

      <TechDetails title="추론 설정 (기술 정보)" hint="입력·출력 텐서, 실행 환경, 결과 형식">
        <KeyValues
          items={[
            { label: "입력 텐서", value: model.inputs.map((i) => `${i.name} ${i.shape}`).join(", ") },
            { label: "출력 텐서", value: model.outputs.map((o) => `${o.name} ${o.shape}`).join(", ") },
            { label: "실행 환경", value: runtimeEnvLine(runtime) ?? (model.supportedEnv.join(", ") || "아직 없음") },
            { label: "결과 형식", value: model.outputFormat },
          ]}
        />
      </TechDetails>
    </div>
  )
}
