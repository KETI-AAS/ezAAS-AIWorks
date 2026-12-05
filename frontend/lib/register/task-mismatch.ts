// 등록 2 단계: 모델 「적용 과제」 와 추론 칸 「문제 종류」 가 서로 다르면 알리는 한 줄. React 없음.
// 알리기만 한다 — 등록 단추 · 요청 몸통은 건드리지 않는다. 어느 쪽이 맞는지는 말하지 않는다.
import { problemWord, taskWord } from "@/lib/register/code-words"

// 두 칸의 값 꼴 대응은 여기 한 곳. 여기 없는 과제(객체 탐지 · 예측 · 기타 …)는 맞댈 문제 종류가 없어 비교하지 않는다.
const PROBLEM_OF_TASK: Record<string, string> = {
  Classification: "classification",
  Regression: "regression",
}

/** 알림 글. 알릴 것이 없으면(같음 · 칸이 빔 · 대응 없는 과제) null. */
export function taskMismatchLine(task: string, problem: string): string | null {
  const expected = Object.hasOwn(PROBLEM_OF_TASK, task) ? PROBLEM_OF_TASK[task] : null
  if (!expected || !problem || expected === problem) return null
  return `고른 적용 과제 ${taskWord(task)} · 추론 칸 문제 종류 ${problemWord(problem)} — 서로 다릅니다. 홈 · 목록 배지는 적용 과제를 따릅니다`
}
