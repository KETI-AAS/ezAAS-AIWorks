// 데이터셋 상세의 「주석 파일」 글. 순수 함수.
import type { AnnotationFile } from "@/lib/data-source/contract"

export function annotationFileText(file: AnnotationFile | null | undefined): string {
  if (file === undefined) return "—" // 응답에 칸이 없음(모름)
  if (file === null) return "없음"
  if (file.name === null) return "자리는 있지만 파일이 담기지 않음"
  return file.format ? `${file.name} · ${file.format.toUpperCase()}` : file.name
}
