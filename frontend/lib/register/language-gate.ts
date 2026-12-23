// AAS 프로그래밍 언어가 파이썬이 아닐 때 화면이 하는 말 — 한 곳. React 없음.
// 12-23 사람: 「1번으로 가자 이런게 기능상으로 그리고 유저한테 서비스 적으로 잘 알려줘야해」 — 파이썬이 아닌 모델은 ONNX 로 내보내야만 서빙한다.
// 13:43 사람: 「등록은 받고 서빙만 막기」 — 그래서 이 글은 「다음」 · 등록을 막지 않고 알리기만 한다.
// 쓰는 곳: ② 모델 파일 머리 알림 · 「AAS 와 대조」 표의 프로그래밍 언어 줄 · 오른쪽 「확인할 것」 · 「이대로 등록할까요?」 모델 카드.
import type { AasLanguage } from "@/lib/register/aas-values"

/** 대조 표의 줄 이름 */
export const LANGUAGE_ITEM = "프로그래밍 언어 (Programming language)"
/** 대조 표에서 AAS 값과 맞대는 쪽: 파일이 아니라 서비스가 돌리는 언어다 */
export const SERVICE_LANGUAGE = "AI 엔진이 돌리는 언어: 파이썬"

/** ONNX 길 한 줄(지금은 열리지 않았다고 함께 말한다). */
export const ONNX_PATH = "서빙하려면 모델을 ONNX 로 내보내 올리면 돼요. ONNX 길은 AI 엔진 준비가 끝나면 열려요."

/** 파이썬이 아닐 때만 한 줄: 무엇이 · 어떻게 되나. 파이썬 · 모름이면 null. */
export function languageIssue(lang: AasLanguage | null | undefined): string | null {
  if (!lang || lang.kind !== "not-python") return null
  return `AI 엔진은 파이썬으로 만든 모델만 돌려요. 이 AAS 의 프로그래밍 언어는 「${lang.raw}」 라 등록은 되지만 추론은 안 돼요.`
}

/** 파이썬이 아닐 때 보이는 알림 전체(까닭 + 다음 할 일). 파이썬 · 모름이면 null. */
export function languageNotice(lang: AasLanguage | null | undefined): string | null {
  const issue = languageIssue(lang)
  return issue ? `${issue} ${ONNX_PATH}` : null
}

/** 언어를 알 수 없을 때 대조 표에 적는 까닭(막지도 알리지도 않는다). 엔진이 어떻게 할지는 약속하지 않는다 — 자리 글은 엔진이 멈출 수 있다. */
export function languageUnknownWhy(lang: AasLanguage): string {
  return lang.raw
    ? `버전 숫자(${lang.raw})만 적혀 있어 어느 언어인지 알 수 없어요 — 파이썬으로 만든 모델만 추론할 수 있어요`
    : "AAS 에 프로그래밍 언어가 적혀 있지 않아 맞대지 못했어요 — 파이썬으로 만든 모델만 추론할 수 있어요"
}
