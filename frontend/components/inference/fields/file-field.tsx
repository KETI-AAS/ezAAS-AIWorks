"use client"

import { FilePicker } from "./file-picker"
import type { FilePartProps } from "./types"

// 이미지도 음성도 아닌 파일 칸. 고르기 · 형식 검사만 한다.
export function FileField(props: FilePartProps) {
  return <FilePicker {...props} />
}
