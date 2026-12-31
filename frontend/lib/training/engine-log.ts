// 엔진 로그 보기의 순수 부분 — 줄 한 칸의 꼴 · 출처 이름 · 안내 글 · 접힌 보기의 상태 · 자동으로 끝까지 따라가는 규칙. React · fetch · 타이머를 모른다.
// 로그 본문은 데이터라서 번역하지도 고치지도 않는다. 우리 쪽 이름표와 안내 글만 우리말로 쓴다.
import { isOmitMarker, lineText, omitText, timeOf, type OutputLine, type OutputState } from "./output-lines"

/** 어느 일의 로그인가. 컨테이너 이름표가 이걸로 정해진다. */
export type LogKind = "train" | "inference" | "prep"

export type LogRow = {
  seq: number
  /** 보는 곳 시간대의 시:분:초. 읽지 못하는 시각은 빈 글. */
  time: string
  /** 엔진이 준 출처 낱말 그대로(화면 글이 아니라 data 속성에만 싣는다). */
  origin: string
  /** 우리말 이름표. */
  badge: string
  /** 줄 본문. 생략 자리 줄만 우리말로 다시 만든 글이고, 나머지는 그대로다. */
  text: string
  omitted: boolean
}

export const ORIGIN_WORD: Record<LogKind, { engine: string; container: string; other: string }> = {
  train: { engine: "엔진", container: "학습 컨테이너", other: "기타" },
  inference: { engine: "엔진", container: "추론 컨테이너", other: "기타" },
  // 올리기 잡의 줄 출처는 build(이미지 짓기) · trial(시험 실행) · engine 이다. container 는 오지 않는다.
  prep: { engine: "엔진", container: "컨테이너", other: "기타" },
}

// 올리기 잡만 쓰는 출처 이름표.
const PREP_ORIGIN_WORD: Record<string, string> = { build: "이미지 짓기", trial: "시험 실행" }

export function originBadge(origin: string, kind: LogKind): string {
  const words = ORIGIN_WORD[kind]
  if (kind === "prep" && Object.hasOwn(PREP_ORIGIN_WORD, origin)) return PREP_ORIGIN_WORD[origin]
  return origin === "engine" ? words.engine : origin === "container" ? words.container : words.other
}

export function rowOf(l: OutputLine, kind: LogKind, dropped: number): LogRow {
  return { seq: l.seq, time: timeOf(l.at), origin: l.origin, badge: originBadge(l.origin, kind), text: lineText(l, dropped), omitted: isOmitMarker(l) }
}

export const rowsOf = (out: OutputState, kind: LogKind): LogRow[] => out.lines.map((l) => rowOf(l, kind, out.dropped))

/** 복사에 넣는 한 줄: 「시:분:초 [이름표] 본문」. 시각이 없으면 그 칸은 뺀다. */
export const rowCopyText = (r: LogRow): string => [r.time, `[${r.badge}]`, r.text].filter((v) => v !== "").join(" ")

export const copyTextOf = (out: OutputState, kind: LogKind): string => rowsOf(out, kind).map(rowCopyText).join("\n")

export const EXPIRED_NOTE = "엔진이 오래된 로그를 지웠어요"

/**
 * 줄 위에 따로 알리는 말. 생략 자리 줄이 이미 줄 안에 있으면 같은 말을 되풀이하지 않는다.
 * 보존 기간이 지나 지운 경우는 줄이 남아 있어도 알린다.
 */
export function notesOf(out: OutputState): string[] {
  const notes: string[] = []
  if (out.expired) notes.push(EXPIRED_NOTE)
  if (out.truncated && !out.lines.some(isOmitMarker)) notes.push(omitText(out.dropped))
  return notes
}

/** 세는 줄 수: 생략 자리 줄은 엔진이 끼운 표시라 줄로 세지 않는다. */
export const countOf = (out: OutputState): number => out.lines.filter((l) => !isOmitMarker(l)).length

const NOUN: Record<LogKind, string> = { train: "학습", inference: "추론", prep: "준비" }

export const summaryText = (kind: LogKind, n: number): string => `${NOUN[kind]} 로그 (${n.toLocaleString("ko-KR")}줄)`

/** 줄이 하나도 없을 때의 말 3가지. */
export function emptyText(kind: LogKind, state: "empty" | "unreadable" | "expired"): string {
  if (state === "unreadable") return `${NOUN[kind]} 로그를 읽지 못했어요`
  if (state === "expired") return EXPIRED_NOTE
  return `엔진이 남긴 ${NOUN[kind]} 로그가 없어요`
}

export type FoldState =
  | { kind: "hidden" }
  | { kind: "message"; text: string }
  | { kind: "fold"; summary: string; count: number }

/**
 * 끝난 일에 붙이는 접힌 로그의 상태.
 * undefined = 이 출처는 줄을 따로 주지 않는다(견본) → 아무것도 그리지 않는다.
 * null = 읽지 못했다. 줄이 없으면 「없어요」, 엔진이 지웠으면 그 말.
 */
export function foldOf(out: OutputState | null | undefined, kind: LogKind): FoldState {
  if (out === undefined) return { kind: "hidden" }
  if (out === null) return { kind: "message", text: emptyText(kind, "unreadable") }
  const count = countOf(out)
  if (count === 0) return { kind: "message", text: emptyText(kind, out.expired ? "expired" : "empty") }
  return { kind: "fold", summary: summaryText(kind, count), count }
}

// ---- 자동으로 끝까지 따라가기 ------------------------------------------------------

/** 끝에서 이만큼(px) 안이면 「끝에 있다」 로 본다. */
export const BOTTOM_SLACK = 24

export const atBottom = (top: number, client: number, height: number, slack = BOTTOM_SLACK): boolean => height - top - client <= slack

/**
 * 줄 수가 바뀔 때의 결정. 끝에 있으면 따라가고(scroll), 위로 올라가 있으면 자리를 두고 새 줄만 센다(unseen).
 * 줄이 줄어드는 경우(생략으로 덜어 냄)는 새 줄이 아니다.
 */
export function followStep(p: { following: boolean; unseen: number; prevCount: number; nextCount: number }): { scroll: boolean; unseen: number } {
  const added = Math.max(p.nextCount - p.prevCount, 0)
  if (p.following) return { scroll: added > 0, unseen: 0 }
  return { scroll: false, unseen: p.unseen + added }
}

export const unseenText = (n: number): string => `새 줄 ${n.toLocaleString("ko-KR")}개 · 끝으로`
