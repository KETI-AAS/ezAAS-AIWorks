// registry 0300 — 등록 2단계 모델 파일 길 고르기(묶음 zip / 파일 하나씩)와 파일 칸 세 상태(빔 · 확인됨 · 오류).
// 판정은 이미 있는 검사만 쓴다: 모델 파일은 확장자 규칙(lib/api/model-bundle), 데이터셋 파일은 labelsFromDataset 결과.
import { DE_MODEL_FILE_EXTENSIONS, isDeModelFile, isZipName } from "@/lib/api/model-bundle"
import type { DatasetLabels } from "@/lib/register/pcb-defaults"

/** 모델 파일을 올리는 길. 「묶음(zip) 하나로」 = 자산 유형 모델 패키지, 「파일 하나씩」 = 나머지 자산 유형. */
export type ModelPath = "zip" | "files"

/** 묶음 길이 고르는 자산 유형(모델 패키지). */
export const ZIP_ASSET_TYPE = "package"

export const PATH_TEXT = {
  zip: "묶음(zip) 하나로",
  zipHelp: "실행 코드 · 모델 · 기준 입력 · 기준 답을 zip 하나로 이미 묶어 둔 경우",
  files: "파일 하나씩",
  filesHelp: "모델 파일 하나를 올리면 데이터셋 파일 첫 줄로 등록할 묶음을 화면이 만듭니다",
} as const

/** 고른 길의 처음 자산 유형. 파일 하나씩은 모드마다 처음 값이 다르다(실제 연결 ml · 견본 weights). */
export function assetTypeForPath(path: ModelPath, filesDefault: string): string {
  return path === "zip" ? ZIP_ASSET_TYPE : filesDefault
}

/** 길을 바꿔 비운 모델 파일 알림. 비운 파일이 없으면 null. */
export function pathChangeNote(droppedName: string | null | undefined): string | null {
  return droppedName ? `올리기 방법을 바꿔 고른 파일(${droppedName})을 비웠습니다. 고른 방법에 맞는 파일을 다시 골라 주세요.` : null
}

/** 파일 칸 상태. checking 은 데이터셋 파일을 읽는 짧은 사이에만 나온다. */
export type FileFieldState =
  | { kind: "empty" }
  | { kind: "checking" }
  | { kind: "ok" }
  | { kind: "error"; message: string }

export const MODEL_FILE_MISSING = `모델 파일은 「${PATH_TEXT.files}」 의 학습된 모델 파일 (ML)(${DE_MODEL_FILE_EXTENSIONS.join(" · ")}) 또는 「${PATH_TEXT.zip}」 (.zip)로 올려야 등록할 수 있습니다.`
export const ZIP_ONLY = `「${PATH_TEXT.zip}」 는 .zip 파일만 등록할 수 있습니다. 모델 파일 하나라면 「${PATH_TEXT.files}」 를 고르세요.`
export const FILES_EXT = `「${PATH_TEXT.files}」 는 학습된 모델 파일 (ML)(${DE_MODEL_FILE_EXTENSIONS.join(" · ")}) 또는 .zip 만 등록할 수 있습니다.`

/** 모델 파일 칸 상태. 실제 연결 모드에서만 확장자를 본다(견본 모드는 검사가 없어 고름 = 확인됨). */
export function modelFileState(o: { live: boolean; path: ModelPath | null; fileName: string | null | undefined }): FileFieldState {
  if (!o.fileName) return { kind: "empty" }
  if (!o.live) return { kind: "ok" }
  if (o.path === "zip") return isZipName(o.fileName) ? { kind: "ok" } : { kind: "error", message: ZIP_ONLY }
  return isZipName(o.fileName) || isDeModelFile(o.fileName) ? { kind: "ok" } : { kind: "error", message: FILES_EXT }
}

/** 데이터셋 파일 칸 상태. 실제 연결 모드에서 파일은 선택이라 비었을 때 오류가 아니다. */
export function datasetFileState(o: { live: boolean; fileName: string | null | undefined; labels: DatasetLabels | null }): FileFieldState {
  if (!o.fileName) return { kind: "empty" }
  if (!o.live) return { kind: "ok" }
  if (!o.labels) return { kind: "checking" }
  return o.labels.ok ? { kind: "ok" } : { kind: "error", message: o.labels.reason }
}
