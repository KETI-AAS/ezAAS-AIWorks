"use client"

import { Power } from "lucide-react"
import Image from "next/image"
import Link from "next/link"

import { ServingStatus } from "@/components/inference/run-status"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import type { Serving } from "@/hooks/use-model-serving"
import type { Binding } from "@/lib/de/bindings"
import type { ContractResult } from "@/lib/inference/contract"
import { contractSourceLine } from "@/lib/inference/workbench-text"
import { taskOf } from "@/lib/registry/catalog-adapter"
import { modelEntryHref } from "@/lib/registry/model-links"
import { getTaskThumbnail } from "@/lib/registry-data"

type Props = {
  model: { id: string; name: string }
  binding: Binding | null
  result: ContractResult
  serving: Serving | null
  loadError: string | null
  // 학습으로 생긴 버전이면 「학습으로 생긴 버전 · 등록은 버전 N」 한 줄
  laterLine: string | null
  // 상태 카드 둘째 줄 「프레임워크 · 알고리즘」. 값이 없으면 줄을 숨긴다(지어내지 않는다).
  engineLine?: string | null
  onTurnOff: () => void
}

// 과제 그림. 회귀 · 기타는 그림이 없어(자리 표시 그림) 자리를 숨긴다.
function Thumbnail({ problemType }: { problemType: string | null }) {
  const src = getTaskThumbnail(taskOf(problemType))
  if (src === "/placeholder.svg") return null
  return (
    <div className="relative hidden size-16 shrink-0 overflow-hidden rounded-2xl border border-border bg-muted sm:block" data-testid="task-thumbnail">
      <Image src={src} alt="" fill priority className="object-cover" sizes="64px" />
    </div>
  )
}

// 입력 · 출력 칸 수와 입력 정보 출처를 작은 회색 줄로(e2e 가 읽는다).
function SourceLine({ result }: { result: ContractResult }) {
  const contract = result.ok ? result.contract : null
  const sourceText = contractSourceLine(result)
  return (
    <p className="mt-1 text-xs text-muted-foreground">
      {contract ? `입력 ${contract.inputs.length}칸 · 출력 ${contract.outputs.length}칸${sourceText ? " · " : ""}` : ""}
      {sourceText ? <span data-testid="contract-source">{sourceText}</span> : null}
      {contract?.source === "engine" && contract.provenance !== "real" ? (
        <Badge variant="outline" className="ml-2" data-testid="contract-provenance-badge">
          {contract.provenance === "simulated" ? "예시 자료(실제 아님)" : "실제 값인지 모름"}
        </Badge>
      ) : null}
    </p>
  )
}

export function ModelHead({ model, binding, result, serving, loadError, laterLine, engineLine = null, onTurnOff }: Props) {
  const contract = result.ok ? result.contract : null
  return (
    <div className="flex flex-col gap-5" data-testid="model-head">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
        <div className="flex min-w-0 items-start gap-4">
          <Thumbnail problemType={contract?.problemType ?? null} />
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Badge variant="outline">추론 시험</Badge>
              {binding ? <Badge variant="secondary" className="font-mono">버전 번호 {binding.versionId}</Badge> : null}
            </div>
            <h1 className="text-balance text-2xl font-semibold tracking-tight md:text-3xl">{model.name}</h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">모델이 받는 입력 칸에 값을 넣어 추론 결과를 확인합니다.</p>
            {laterLine ? (
              <p className="mt-1 text-sm text-muted-foreground" data-testid="later-version-line">
                {laterLine}
              </p>
            ) : null}
            <SourceLine result={result} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" nativeButton={false} render={<Link href={modelEntryHref(model.id)} />}>
            모델 상세
          </Button>
          {/* 추론 못 하는 판은 끄기 단추를 숨기고 아래 까닭 카드 하나만(0171 걷기 ④-2) */}
          {result.ok ? (
            <Button variant="destructive" onClick={onTurnOff} disabled={!binding || serving?.state !== "on"}>
              <Power />
              모델 끄기
            </Button>
          ) : null}
        </div>
      </div>
      {result.ok ? (
        <Card size="sm">
          <CardContent className="py-1">
            <ServingStatus serving={serving} loadError={loadError} connected={binding !== null} canRun={result.ok} detail={engineLine} />
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}
