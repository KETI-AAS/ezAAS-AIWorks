// 잡이 다시 시도될 때 화면에 붙이는 문구. React 없음. 숫자는 엔진이 준 값뿐이다.

// 일꾼은 30초마다 리스를 민다. 두 번 놓치면 알린다. 엔진 리스(120초)가 지나면 잡은 대기로 돌아간다.
export const SILENT_AFTER_SECONDS = 60

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)

// 쥔 상태(starting · running)에서 일꾼 소식이 끊긴 지 오래면 말한다. 초는 엔진 시계로 잰 값 그대로 쓴다.
export function silentWord(status: string | null | undefined, silentSeconds: number | null | undefined): string | null {
  if (status !== "starting" && status !== "running") return null
  if (!isNum(silentSeconds) || silentSeconds < SILENT_AFTER_SECONDS) return null
  return `${silentSeconds}초 동안 소식 없음 — AI 엔진을 기다리는 중`
}

// 두 번째 시도부터 까닭을 말한다. 추론은 처음부터 다시 세고, 학습은 같은 컨테이너에 붙어 이어 센다.
export function attemptWord(attempt: number | null | undefined, restarted: boolean | null | undefined): string | null {
  if (!isNum(attempt) || attempt <= 1) return null
  return restarted === true
    ? `다시 시작(시도 ${attempt}) — 처음부터 다시 셉니다`
    : `다시 붙음(시도 ${attempt}) — AI 엔진이 바뀌어 이어 셉니다`
}
