// registry 0300 — 등록 2단계 모델 파일 한 칸(묶음 zip 이든 모델 파일이든)과 파일 칸 세 상태(빔 · 확인됨 · 오류).
// 판정은 이미 있는 검사만 쓴다: 모델 파일은 확장자 규칙(lib/api/model-bundle), 데이터셋 파일은 labelsFromDataset 결과.
import { DE_MODEL_FILE_EXTENSIONS, isDeployEngineModelFile, isZipName } from "@/lib/api/model-bundle"
import { extensionOf, PYTORCH_NEEDS_BUNDLE } from "@/lib/register/bundle/tools"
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

/** 파일 칸 상태. checking 은 데이터셋 파일을 읽는 짧은 사이에만 나온다. */
export type FileFieldState =
  | { kind: "empty" }
  | { kind: "checking" }
  | { kind: "ok" }
  | { kind: "error"; message: string }

export const MODEL_FILE_MISSING = `모델 파일은 학습된 모델 파일 (ML)(${DE_MODEL_FILE_EXTENSIONS.join(" · ")}) 또는 묶음(.zip)으로 올려야 등록할 수 있습니다.`
export const MODEL_FILE_EMPTY = "모델 파일이나 묶음(zip)을 올려 주세요."
export const FILES_EXT = `학습된 모델 파일 (ML)(${DE_MODEL_FILE_EXTENSIONS.join(" · ")}) 또는 묶음(.zip)만 등록할 수 있습니다.`

/** 모델 파일 칸 상태. 실제 연결 모드에서만 확장자를 본다(견본 모드는 검사가 없어 고름 = 확인됨). 묶음이든 파일이든 한 칸이다. */
export function modelFileState(o: { live: boolean; fileName: string | null | undefined }): FileFieldState {
  if (!o.fileName) return { kind: "empty" }
  if (!o.live) return { kind: "ok" }
  // .pth 도 PyTorch 모델이다(엔진이 확장자로 PyTorch 로 본다) — 「확장자가 안 맞아요」 가 아니라 무엇이 문제인지 말한다.
  if (extensionOf(o.fileName) === ".pth") return { kind: "error", message: PYTORCH_NEEDS_BUNDLE }
  return isZipName(o.fileName) || isDeployEngineModelFile(o.fileName) ? { kind: "ok" } : { kind: "error", message: FILES_EXT }
}

/** 데이터셋 파일 칸 상태. 실제 연결 모드에서 파일은 선택이라 비었을 때 오류가 아니다. */
export function datasetFileState(o: { live: boolean; fileName: string | null | undefined; labels: DatasetLabels | null }): FileFieldState {
  if (!o.fileName) return { kind: "empty" }
  if (!o.live) return { kind: "ok" }
  if (!o.labels) return { kind: "checking" }
  return o.labels.ok ? { kind: "ok" } : { kind: "error", message: o.labels.reason }
}
