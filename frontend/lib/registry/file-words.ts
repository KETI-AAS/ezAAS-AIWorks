// 모델 상세의 파일 내려받기 글(0221). 서비스가 가른 데이터셋 꼴 낱말과 단추 · 까닭 글을 한 곳에 둔다.
// 꼴 낱말은 서비스 dataset_file.py 의 목록(csv · tsv · parquet · json · xlsx · zip · other)과 같다 — 모르는 낱말은 「그 밖의 꼴」로 보인다.
const DATASET_FORMAT_WORDS: Record<string, string> = {
  csv: "CSV",
  tsv: "TSV",
  parquet: "Parquet",
  json: "JSON",
  xlsx: "엑셀(xlsx)",
  zip: "ZIP",
  other: "그 밖의 꼴",
}

export function datasetFormatWord(format: string): string {
  return DATASET_FORMAT_WORDS[format] ?? DATASET_FORMAT_WORDS.other
}

export const NO_MODEL_FILE_REASON = "이 판에는 모델 파일 정보가 없습니다."
export const NO_DATASET_FILE_REASON = "이 등록에는 데이터셋 파일이 없습니다(12-07 앞 등록)"

export const FILE_DOWNLOAD_NOTE = "이 판을 등록할 때 올린 파일을 그대로 받습니다. 공개 범위가 비공개이면 등록한 사람만 받을 수 있습니다."

export type FileKind = "model" | "dataset" | "annotation"

// 주석 파일 줄(0258) — 데이터셋 · AI 페어 상세. 꼴은 등록이 내용으로 가린 것(AAS 에 적힌 형식 표시는 틀릴 수 있다)
export const ANNOTATION_LABEL = "주석 파일 (Annotation)"
export const ANNOTATION_FORMAT_WORDS: Record<"xlsx" | "csv", string> = { xlsx: "엑셀(xlsx)", csv: "CSV" }
export const ANNOTATION_NOT_PACKED = "AAS 에 경로만 있고 파일은 담기지 않았습니다"
export const ANNOTATION_NO_DOWNLOAD = "이 데이터셋에 묶인 등록이 없어 받을 수 없습니다"

/** 같은 출처의 중계 주소. versionId 는 고른 판 번호. */
export function fileDownloadHref(versionId: number, kind: FileKind): string {
  return `/api/model-registrations/${versionId}/files/${kind}`
}
