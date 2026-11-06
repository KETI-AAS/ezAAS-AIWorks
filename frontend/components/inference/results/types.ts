import type { OutputField } from "@/lib/inference/contract"

// 결과 부품이 받는 값. inputFile 은 이번 실행에서 보낸 파일이고, 이력에서 연 결과에는 없다(null).
export type ResultPartProps = {
  output: OutputField
  value: unknown
  inputFile: File | null
}
