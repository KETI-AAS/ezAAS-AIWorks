// 학습 시작 주소의 모델 미리 고르기(0168). 순수 모듈 — 주소 인자 읽기 · 어느 줄을 고를지 · 학습 계약을 보고 고를지 말지.
// 주소 만들기는 lib/registry/model-links.ts 의 trainHref 한 곳이다. 인자 `model=reg-N` 의 N 은 모델 버전 번호(0167).
import type { TrainContractState } from "@/hooks/use-train-contract"
import { catalogModelVersion } from "@/lib/registry/catalog-ids"

import { contractView } from "./train-contract"

export type PreselectArg = { kind: "none" } | { kind: "bad"; raw: string } | { kind: "version"; versionId: number }

/** 주소의 model 인자(없음 · 여러 개 · 낱말)를 읽는다. 여러 개면 첫째. 빈 값은 없음. reg-N 꼴이 아니면 bad. */
export function parsePreselectArg(raw: string | string[] | undefined): PreselectArg {
  const first = Array.isArray(raw) ? raw[0] : raw
  if (first === undefined || first.trim() === "") return { kind: "none" }
  const versionId = catalogModelVersion(first.trim())
  return versionId === null ? { kind: "bad", raw: first.trim() } : { kind: "version", versionId }
}

type Row = { composition: number; versionId: number }

export type PreselectPlan =
  | { kind: "none" }
  | { kind: "note"; message: string }
  // 그 줄을 찾았다 — 학습 계약을 읽어 보고 고를지 정한다.
  | { kind: "check"; versionId: number; composition: string }

/** 인자 + 올린 모델 줄 → 할 일. rows 가 null(등록 서버에 못 닿음)이면 고르기 칸이 이미 까닭을 보이니 따로 말하지 않는다. */
export function planPreselect(arg: PreselectArg, rows: Row[] | null): PreselectPlan {
  if (arg.kind === "none" || rows === null) return { kind: "none" }
  if (arg.kind === "bad") return { kind: "note", message: `주소의 모델 번호(${arg.raw})를 읽지 못해 고르지 않았습니다. 아래에서 모델을 고르세요.` }
  const row = rows.find((r) => r.versionId === arg.versionId)
  if (!row) return { kind: "note", message: `주소가 가리킨 모델 버전(reg-${arg.versionId})은 올린 모델 목록에 없어 고르지 않았습니다. 아래에서 모델을 고르세요.` }
  return { kind: "check", versionId: row.versionId, composition: String(row.composition) }
}

export type PreselectResult = {
  /** 고를 짝(고르기 칸의 값). 고르지 않으면 null. */
  composition: string | null
  /** 고르지 않은 까닭 한 줄. 없으면 null. */
  note: string | null
}

/** 계획 + 그 판의 학습 계약 읽기 상태 → 결과. 학습할 수 없는 판 · 계약을 못 읽은 판은 고르지 않고 까닭을 말한다. */
export function resolvePreselect(plan: PreselectPlan, contract: TrainContractState): PreselectResult {
  if (plan.kind === "none") return { composition: null, note: null }
  if (plan.kind === "note") return { composition: null, note: plan.message }
  if (contract.kind === "idle" || contract.kind === "loading") return { composition: null, note: null }
  if (contract.kind === "fail") return { composition: null, note: `이 모델 버전의 학습 스키마를 불러오지 못해 고르지 않았습니다. ${contract.message}` }
  const c = contractView(contract.view)
  if (c.trainable) return { composition: plan.composition, note: null }
  const why = c.reason === null ? "AI 엔진이 까닭을 적지 않았습니다." : `${c.reason} — ${c.reasonText}`
  return { composition: null, note: `이 모델 버전은 학습할 수 없어 고르지 않았습니다. ${why}` }
}
