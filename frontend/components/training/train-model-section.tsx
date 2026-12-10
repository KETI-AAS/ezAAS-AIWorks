"use client"

import type { TrainContractState } from "@/hooks/use-train-contract"
import type { TrainContractView } from "@/lib/de/client"
import { contractView } from "@/lib/training/train-contract"

// 서버가 넘긴 「올린 모델」 행에서 화면에 쓰는 칸만.
export type ModelChoice = { composition: number; versionId: number; name: string; versionLabel: string | null }

const MISSING = "정보 없음"

export function ModelContract({ state }: { state: TrainContractState }) {
  return (
    <section className="rounded-lg border border-border p-3 text-sm" data-testid="train-model-contract">
      <h3 className="font-medium">고른 모델의 학습 정보</h3>
      {state.kind === "idle" && <p className="text-muted-foreground">모델을 고르면 학습에 필요한 정보를 불러옵니다.</p>}
      {state.kind === "loading" && <p className="text-muted-foreground">불러오는 중</p>}
      {state.kind === "fail" && (
        <p className="text-destructive" data-testid="train-contract-error">
          학습 정보를 불러오지 못했습니다. {state.message}
          {state.code && <> ({state.code})</>}
        </p>
      )}
      {state.kind === "ok" && <ContractBody view={state.view} />}
    </section>
  )
}

function ContractBody({ view }: { view: TrainContractView }) {
  const c = contractView(view)
  return (
    <div className="flex flex-col gap-1">
      {c.simulated && (
        <p className="text-xs text-muted-foreground" data-testid="train-contract-simulated">
          예시 결과(실제 모델 값 아님)
        </p>
      )}
      <p data-testid="train-contract-trainable" data-trainable={String(c.trainable)}>
        {c.trainable ? "학습할 수 있습니다" : "학습할 수 없습니다"}
      </p>
      {c.reason !== null && (
        <p>
          이유 <code data-testid="train-contract-reason">{c.reason}</code> —{" "}
          <span data-testid="train-contract-reason-text">{c.reasonText}</span>
        </p>
      )}
      <p>
        알고리즘: <span data-testid="train-contract-algorithm">{c.algorithm ?? MISSING}</span>
      </p>
      <p>
        문제 종류: <span data-testid="train-contract-problem-type">{c.problemType ?? MISSING}</span>
      </p>
      <p>
        정답 열: <span data-testid="train-contract-target">{c.target ?? MISSING}</span>
      </p>
      <p>
        라벨: <span data-testid="train-contract-labels">{c.labels === null ? MISSING : c.labels.join(" · ")}</span>
      </p>
      <p>입력 열 {c.features.length}개</p>
      <ol className="list-decimal pl-5">
        {c.features.map((f) => (
          <li key={f.order} data-testid="train-contract-feature" data-order={f.order}>
            <code>{f.name}</code> — {f.dtype}
          </li>
        ))}
      </ol>
    </div>
  )
}
