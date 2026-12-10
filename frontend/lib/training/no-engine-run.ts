// 학습 6 · 7단계 견본 길(등록 서버에 연결되지 않은 화면)의 글 · 값(카드 0305). React · DOM 없음.
//
// 원칙(0301 의 연장): 이 길은 AI 엔진에 학습 잡을 보내지 않는다 — 학습이 없다. 그래서 진행률 · 로그 줄 · 성능 · 새 판 · 완료 시간은
// 지어내지 않고 「아직 없음」 이다. 화면 요소(진행 카드 · 로그 카드 · 성능 비교 · 모델 정보 · 단추)는 두고 값만 바꾼다.

import { NOT_YET } from "@/lib/training/mapping-view"

export { NOT_YET }

export const NO_ENGINE_REASON = "AI 엔진이 연결되지 않아 학습을 시작할 수 없습니다"
export const RUN_TITLE = "학습을 시작할 수 없습니다"
export const RUN_SUBTITLE = "AI 엔진이 연결되지 않았습니다"
export const RUN_PANEL_NOTE = "엔진이 연결된 화면에서는 학습 설정을 엔진에 보내 학습 잡을 만듭니다."
export const LOG_EMPTY = "학습 로그 아직 없음 — 엔진이 학습 잡을 돌리면 엔진 보고가 여기에 나옵니다"
export const RESULT_EMPTY = "학습 결과 아직 없음 — 학습하지 않았습니다"
export const RESULT_BANNER_TITLE = "학습하지 않았습니다"
export const RESULT_BANNER_NOTE = "AI 엔진이 연결되지 않아 새 모델이 없습니다."
export const NO_DOWNLOAD = "받을 새 모델이 없습니다"

/** 7단계 모델 정보 칸의 값. 학습이 없으므로 새 판 · 완료 시간은 늘 「아직 없음」, 학습 데이터는 올린 파일 이름 또는 「아직 없음」. */
export type NoEngineResultView = {
  modelName: string
  baseVersion: string
  newVersion: string
  datasetFileName: string
  completedAt: string
}

export function noEngineResultView(model: { name: string; version: string }, fileName: string | null | undefined): NoEngineResultView {
  const name = fileName?.trim()
  return {
    modelName: model.name,
    baseVersion: model.version,
    newVersion: NOT_YET,
    datasetFileName: name ? name : NOT_YET,
    completedAt: NOT_YET,
  }
}
