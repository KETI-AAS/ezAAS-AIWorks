import type { Dataset, DatasetOrigin } from "@/lib/data-source/contract"

/**
 * 데이터셋 이름을 화면에 보일 때의 규칙. 저장값 · 요청 · 키 · 번호에는 쓰지 않는다.
 * AAS 의 이름 칸이 「Null」 · 「None」 같은 빈 자리 글이면 이름이 아니라 빈 값으로 읽는다.
 */
const PLACEHOLDERS = new Set(["null", "none", "nil", "undefined", "n/a", "na", "-", "--"])

export function datasetNameText(raw: string | null | undefined): string {
  const t = raw?.trim() ?? ""
  if (t === "") return "이름 없음"
  return PLACEHOLDERS.has(t.toLowerCase()) ? `이름 없음(AAS 값 ${t})` : raw!
}

/**
 * 등록할 때 적은 제목을 앞에, 저장된 이름(urn 일 수 있음)은 곁에 작게.
 * 자료 어댑터가 `Dataset.name` · `Dataset.aasName` 두 칸을 채울 때 부른다.
 */
export function datasetNameFields(name: string | null | undefined, title?: string | null): Pick<Dataset, "name" | "aasName"> {
  const t = title?.trim() ?? ""
  if (t === "") return { name: datasetNameText(name) }
  const raw = name?.trim() ?? ""
  if (raw === "" || raw === t || PLACEHOLDERS.has(raw.toLowerCase())) return { name: t }
  return { name: t, aasName: raw }
}

const MAX_RUNS_SHOWN = 3

/** 줄의 출처 한 줄. 학습 결과 등록은 원래 줄과 이름이 같은 새 줄을 만들기 때문에 이것으로 두 줄을 가른다. */
export function originLine(origin: DatasetOrigin): string {
  if (origin.kind === "uploaded") return "올린 데이터 (Uploaded)"
  const ids = origin.runs.map((r) => r.runId)
  const rest = ids.length - MAX_RUNS_SHOWN
  const runs = `학습 ${ids.slice(0, MAX_RUNS_SHOWN).join(" · ")}${rest > 0 ? ` 외 ${rest}` : ""}`
  if (origin.runs.length === 1) return `학습 데이터 (Trained) · ${runs} · ${origin.runs[0].modelName ?? "지운 모델"}`
  const models = new Set(origin.runs.map((r) => r.modelEntryId ?? `run-${r.runId}`)).size
  return `학습 데이터 (Trained) · ${runs} · 모델 ${models}개`
}

/** 이름 아래에 붙는 작은 줄들. 값이 없는 줄은 만들지 않는다. */
export function datasetSubLines(d: Pick<Dataset, "aasName" | "origin">): string[] {
  return [...(d.aasName ? [d.aasName] : []), ...(d.origin ? [originLine(d.origin)] : [])]
}
