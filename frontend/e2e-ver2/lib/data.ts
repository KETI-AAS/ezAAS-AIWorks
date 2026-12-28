// 견본 자리 · Instance 이름 · 시험이 등록하며 붙이는 제목. 파일 해시와 출처는 fixtures/README.md.
import path from "node:path"

export const FIXTURES = path.resolve(__dirname, "..", "fixtures")
const at = (...p: string[]) => path.join(FIXTURES, ...p)

export const INSTANCE = {
  normal: "C364B_Normal", // 910012 · 판정만
  probability: "C364_CatBoost_Normal", // 910009 · 판정과 확률
  noPackage: "C359_CatBoost_NoSuchPackage", // 910004
  crash: "C364B_NoEntry", // 910013 · 묶음만 「실행하면 멈춤」 으로 바꿈
} as const

export const TARGET = "machine_failure"

export const TABLE = {
  training: at("ai4i2020-train-contract55.csv"),
  twoSheets: at("tables", "in-ref-two-sheets.xlsx"),
  titleRows: at("tables", "in-ref-title-rows-date.xlsx"),
  columnNotes: at("tables", "column-notes.csv"),
  inRef: at("tables", "in-ref.csv"),
  inChanged: at("tables", "in-changed.csv"),
  inBig: at("tables", "in-big10000.csv"),
  answers: at("tables", "정답있음-20줄.csv"),
  answersFlipped: at("tables", "정답있음-앞셋틀림.csv"),
  torqueMissingTrain: at("tables", "학습-Torque빠짐.csv"),
  textAndBlankTrain: at("tables", "학습-글과빈칸섞임.csv"),
  sampleInput: at("tables", "학습7-견본입력.csv"),
  longName: at("tables", "설비 고장 학습 데이터 (2026년 12월 · 아주 긴 한글 파일 이름을 가진 견본 파일입니다 끝까지 보이나요).csv"),
} as const

export const BAD = {
  empty: at("bad", "in-empty.csv"),
  headerOnly: at("bad", "in-header-only.csv"),
  cp949NoTarget: at("bad", "in-cp949-extra-col.csv"),
  text: at("bad", "in-ref.txt"),
  brokenAasx: at("bad", "broken.aasx"),
  noTarget: at("bad", "train-no-target.csv"),
  torqueMissingNoTarget: at("bad", "in-missing-col.csv"),
  semicolon: at("bad", "in-semicolon.csv"),
  fiveRows: at("bad", "train-5rows.csv"),
  reordered: at("bad", "in-reordered.csv"),
  textInNumber: at("bad", "in-text-in-number.csv"),
} as const

export const BUNDLE = {
  normal: at("bundles", "910012-bundle.zip"),
  probability: at("bundles", "910009-bundle.zip"),
  noPackage: at("bundles", "910004-bundle.zip"),
  fixed: at("bundles", "910001-bundle.zip"), // 910004 에 다시 올리는 고친 묶음
  crash: at("bundles", "910013-crash-bundle.zip"),
  noEntry: at("bundles", "bundle-no-entry.zip"),
  notBundle: at("bundles", "not-a-bundle.zip"),
} as const

export const DATASET_TITLE = "e2e AI4I 데이터셋"
export const MODEL_TITLE = {
  normal: "e2e 정상 모델",
  probability: "e2e 확률 모델",
  noPackage: "e2e 없는 패키지",
  fixed: "e2e 고친 묶음",
  crash: "e2e 실행하면 멈춤",
} as const
