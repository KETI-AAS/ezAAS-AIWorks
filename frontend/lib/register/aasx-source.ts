// 등록 응답의 aasx_source(서비스가 AASX 를 어디서 얻었나)를 결과 화면 한 줄 글로 바꾼다. React 없음. 모르는 값 · 없는 값은 줄을 보이지 않는다.
import type { Registered } from "@/lib/register/client"

const TEXT: Record<NonNullable<Registered["aasx_source"]>, string> = {
  hub: "Hub 에서 받음",
  mirror: "서버2 사본으로 만듦",
  upload: "올린 파일",
}

export function aasxSourceText(source: unknown): string | null {
  return typeof source === "string" && Object.hasOwn(TEXT, source) ? TEXT[source as keyof typeof TEXT] : null
}
