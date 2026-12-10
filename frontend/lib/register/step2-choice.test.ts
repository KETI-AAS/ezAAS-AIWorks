// registry 0300: 모델 파일 길 고르기 · 파일 칸 세 상태. 파일 이름은 지어낸 것만 쓴다.
import { describe, expect, it } from "vitest"

import {
  assetTypeForPath,
  datasetFileState,
  FILES_EXT,
  modelFileState,
  pathChangeNote,
  ZIP_ONLY,
} from "@/lib/register/step2-choice"

describe("길 → 자산 유형", () => {
  it("묶음 길은 모델 패키지, 파일 하나씩은 모드의 처음 값", () => {
    expect(assetTypeForPath("zip", "ml")).toBe("package")
    expect(assetTypeForPath("files", "ml")).toBe("ml")
    expect(assetTypeForPath("files", "weights")).toBe("weights")
  })
  it("길을 바꿔 비운 파일이 있을 때만 알림", () => {
    expect(pathChangeNote("sample-model.joblib")).toContain("sample-model.joblib")
    expect(pathChangeNote(null)).toBeNull()
  })
})

describe("모델 파일 칸 상태", () => {
  it("파일이 없으면 빔", () => {
    expect(modelFileState({ live: true, path: "zip", fileName: null })).toEqual({ kind: "empty" })
  })
  it("묶음 길에 .zip 이면 확인됨", () => {
    expect(modelFileState({ live: true, path: "zip", fileName: "sample-bundle.zip" })).toEqual({ kind: "ok" })
  })
  it("묶음 길에 .tar 나 모델 파일 하나면 오류", () => {
    expect(modelFileState({ live: true, path: "zip", fileName: "sample-bundle.tar" })).toEqual({ kind: "error", message: ZIP_ONLY })
    expect(modelFileState({ live: true, path: "zip", fileName: "sample-model.joblib" })).toEqual({ kind: "error", message: ZIP_ONLY })
  })
  it("파일 하나씩 길은 등록 문과 같은 확장자 규칙", () => {
    expect(modelFileState({ live: true, path: "files", fileName: "sample-model.joblib" })).toEqual({ kind: "ok" })
    expect(modelFileState({ live: true, path: "files", fileName: "sample-bundle.zip" })).toEqual({ kind: "ok" })
    expect(modelFileState({ live: true, path: "files", fileName: "sample-weights.safetensors" })).toEqual({ kind: "error", message: FILES_EXT })
  })
  it("견본 모드는 검사가 없어 고르면 확인됨", () => {
    expect(modelFileState({ live: false, path: "files", fileName: "sample-weights.safetensors" })).toEqual({ kind: "ok" })
  })
})

describe("데이터셋 파일 칸 상태", () => {
  it("실제 연결 모드에서 비었으면 오류가 아니라 빔", () => {
    expect(datasetFileState({ live: true, fileName: undefined, labels: null })).toEqual({ kind: "empty" })
  })
  it("읽는 동안은 확인 중, 읽은 뒤에는 결과대로", () => {
    expect(datasetFileState({ live: true, fileName: "sample-data.csv", labels: null })).toEqual({ kind: "checking" })
    expect(datasetFileState({ live: true, fileName: "sample-data.csv", labels: { ok: true, classValues: ["0", "1"], rows: 2 } })).toEqual({ kind: "ok" })
  })
  it("읽기 실패면 그 까닭 글로 오류", () => {
    expect(datasetFileState({ live: true, fileName: "sample-data.txt", labels: { ok: false, reason: "CSV 가 아닙니다" } })).toEqual({
      kind: "error",
      message: "CSV 가 아닙니다",
    })
  })
})
