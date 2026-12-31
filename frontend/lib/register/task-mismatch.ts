// 등록 2단계: 모델 「태스크」 와 「문제 유형」 이 서로 다르면 알리는 한 줄(4188821 의 규칙). React 없음.
// 알리기만 한다 — 「다음」 도 요청 재료도 건드리지 않는다. 어느 쪽이 맞는지는 말하지 않는다.
import { problemWord } from "@/lib/register/code-words"

// 여기 없는 태스크(Object Detection · OCR · 기타 …)는 맞댈 문제 유형이 없어 비교하지 않는다.
const PROBLEM_OF_TASK: Record<string, string> = { Classification: "classification", Regression: "regression" }

/** 알림 글. 알릴 것이 없으면(같음 · 칸이 빔 · 대응 없는 태스크) null. */
export function taskMismatchLine(task: string, problem: string): string | null {
  const expected = Object.hasOwn(PROBLEM_OF_TASK, task) ? PROBLEM_OF_TASK[task] : null
  if (!expected || !problem || expected === problem) return null
  return `고른 태스크는 ${task}, 문제 유형은 ${problemWord(problem)}예요. 서로 달라요 — 이대로도 등록할 수 있어요.`
}
