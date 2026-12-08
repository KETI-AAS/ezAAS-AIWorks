// 파일 칸 규칙. React 없음.
import { isFileField, type InputField } from "./contract"

const MIME_BY_EXT: Record<string, string[]> = {
  png: ["image/png"],
  jpg: ["image/jpeg"],
  jpeg: ["image/jpeg"],
  webp: ["image/webp"],
  bmp: ["image/bmp", "image/x-ms-bmp"],
  gif: ["image/gif"],
  wav: ["audio/wav", "audio/x-wav", "audio/wave", "audio/vnd.wave"],
  mp3: ["audio/mpeg", "audio/mp3"],
  flac: ["audio/flac", "audio/x-flac"],
  ogg: ["audio/ogg"],
  m4a: ["audio/mp4", "audio/x-m4a"],
}

const norm = (s: string) => s.trim().toLowerCase().replace(/^\./, "")
const extOf = (name: string) => {
  const i = name.lastIndexOf(".")
  return i < 0 ? "" : name.slice(i + 1).toLowerCase()
}

export type FormatCheck = { ok: true } | { ok: false; message: string }

// file_formats 는 확장자(png)나 MIME(image/png)다. 확장자가 목록에 있어야 하고, 브라우저가 준 MIME 이 알려진 것이면 확장자와 맞아야 한다.
export function checkFileFormat(field: Pick<InputField, "fileFormats">, file: { name: string; type: string }): FormatCheck {
  const formats = (field.fileFormats ?? []).map(norm)
  if (formats.length === 0) return { ok: true }
  const ext = extOf(file.name)
  const mime = file.type.toLowerCase()
  const listed = formats.join(", ")
  const extOk = ext !== "" && (formats.includes(ext) || formats.some((f) => f.includes("/") && (MIME_BY_EXT[ext] ?? []).includes(f)))
  const mimeListed = mime !== "" && formats.includes(mime)
  if (!extOk && !mimeListed) {
    return { ok: false, message: `이 파일 형식(${ext || "확장자 없음"})은 받지 않습니다. 받는 형식: ${listed}` }
  }
  const known = MIME_BY_EXT[ext]
  if (extOk && !mimeListed && mime !== "" && known && !known.includes(mime)) {
    return { ok: false, message: `파일 이름은 .${ext} 인데 실제 종류는 ${mime} 입니다. 받는 형식: ${listed}` }
  }
  return { ok: true }
}

export const ONE_FILE_TEXT = "AI 엔진은 지금 파일 하나만 받습니다. 파일 칸이 여러 개이거나 파일 말고 필수 입력이 있는 모델은 보낼 수 없습니다."

export type FilePlan =
  | { kind: "none" }
  | { kind: "single"; field: InputField; others: string[] }
  | { kind: "blocked"; reason: string }

// 파일 칸이 정확히 하나이고 다른 필수 칸이 없으면 보낼 수 있다. 다른 선택 칸은 값이 비어 있을 때만 통과(보내지 못하므로).
export function filePlan(inputs: InputField[]): FilePlan {
  const files = inputs.filter(isFileField)
  if (files.length === 0) return { kind: "none" }
  const others = inputs.filter((f) => !isFileField(f))
  if (files.length > 1 || others.some((f) => f.required)) return { kind: "blocked", reason: ONE_FILE_TEXT }
  return { kind: "single", field: files[0], others: others.map((f) => f.name) }
}
