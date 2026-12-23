// 값 칸 아래 출처 줄. 값이 어디서 왔는지는 여기 한 곳에서 정하고, 화면은 문장만 받는다. React 없음.

export type Origin =
  /** AAS 에 적힌 값 그대로 */
  | { kind: "aas"; aas: string }
  /** AAS 에 값이 있는데 사람이 다른 값으로 고침 */
  | { kind: "edited"; aas: string }
  | { kind: "datasetFile" }
  | { kind: "modelFile" }
  /** AAS 가 못 준 값을 화면이 PCB 기본값으로 채움 */
  | { kind: "default" }
  | { kind: "typed" }
  /** AAS 에서 읽는 칸인데 AAS 에 값이 없음(비었거나 Null · - 같은 자리 글). editable 이면 사람이 그 자리에서 적을 수 있는 칸이다. */
  | { kind: "missing"; editable?: boolean }
  /** AAS 에서 읽지 않는 칸이고 아직 빔 */
  | { kind: "own" }
  /** 이미 등록된 데이터셋의 이름을 그대로 쓰는 잠긴 칸 */
  | { kind: "reused" }

export function originOf(
  value: string,
  from: {
    /** AAS 에 적힌 값. AAS 에서 읽는 칸이 아니면 넘기지 않고, 읽는 칸인데 없으면 null. */
    aas?: string | null
    /** AAS 말고 다른 곳에서 화면이 채운 값 */
    derived?: { value: string; kind: "datasetFile" | "modelFile" | "default" } | null
    /** 사람이 적을 수 있는 칸. AAS 에 값이 없을 때 「직접 적을 수 있어요」 를 덧붙인다. */
    editable?: boolean
  },
): Origin {
  const { aas, derived, editable } = from
  if (value && derived && value === derived.value) return { kind: derived.kind }
  if (value && aas) return { kind: value === aas ? "aas" : "edited", aas }
  if (value) return { kind: "typed" }
  // AAS 에 값이 있는데 사람이 비웠다: 고친 것이다.
  if (aas) return { kind: "edited", aas }
  return aas === undefined ? { kind: "own" } : editable ? { kind: "missing", editable: true } : { kind: "missing" }
}

/** 잠긴 이름 칸의 출처 줄 — 왜 잠겼나 한 줄 */
export const REUSED_LINE = "이미 등록된 데이터셋의 이름이라 바꿀 수 없어요."

export function sourceLine(o: Origin): string {
  switch (o.kind) {
    case "aas":
      return `AAS에는 ${o.aas}로 적혀 있어요.`
    case "edited":
      return `직접 고쳤어요. AAS에는 ${o.aas}로 적혀 있어요.`
    case "datasetFile":
      return "데이터셋 파일에서 읽었어요."
    case "modelFile":
      return "모델 파일에서 정했어요."
    case "default":
      return "AAS에 없어서 기본값을 넣었어요."
    case "typed":
      return "직접 입력했어요."
    case "missing":
      return o.editable ? "AAS에 적혀 있지 않아요 \u2014 직접 적을 수 있어요." : "AAS에 적혀 있지 않아요."
    case "own":
      return "직접 적는 값이에요."
    case "reused":
      return REUSED_LINE
  }
}
