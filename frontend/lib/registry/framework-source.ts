// 프레임워크가 어디서 왔나(0284) — 엔진이 모델 파일에서 읽은 값(framework_file)과 명판 값(AAS · 옛 판의 사람 고침)을 맞댄다. React 없음.
// 엔진은 파일 값으로 띄우고(prep/match.py), 명판 글을 이름 하나로 만든 뒤 다르면 알림만 남긴다. 여기 맞대기도 그와 같다:
//  · 명판 글에서 아는 이름이 하나면 그 이름과 맞댄다(「CatBoost 1.2.5」 는 catboost 와 같다)
//  · 아는 이름이 둘 이상이면(「PyTorch → ONNX」) 어느 것인지 몰라 말하지 않는다
//  · 아는 이름이 없으면 글 전체가 다른 이름이다(엔진 _canon_framework 와 같음)
// 파일 값을 모를 때는 같다고도 다르다고도 하지 않고, 보이는 값이 명판 값이라는 것만 말한다.
import { aasFrameworkNames } from "@/lib/register/bundle/tools"
import { frameworkWord } from "@/lib/register/code-words"

export type FrameworkSource = {
  framework_file?: string | null
  framework_file_checked?: boolean
  framework_declared?: string | null
  framework_declared_source?: string | null
}

export type FrameworkNote =
  /** 파일 값과 명판 값이 다르다 — 화면은 파일 값을 보인다. 값은 화면 이름 */
  | { kind: "differs"; file: string; declared: string; declaredFrom: "aas" | "override" }
  /** 파일 값을 아직 모른다(준비 전 · 실패 · 확인 필요) — 보이는 값은 명판 값 */
  | { kind: "not-checked" }
  /** 엔진이 열어 봤지만 파일 꼴(피클 등)로는 모른다 — 보이는 값은 명판 값 */
  | { kind: "unknown-format" }

/** 응답 칸 넷 → 알릴 것 하나, 알릴 것이 없으면(같음 · 맞댈 수 없음 · 값 없음 · 옛 응답) null. */
export function frameworkNote(m: FrameworkSource): FrameworkNote | null {
  const file = m.framework_file ?? null
  const declared = m.framework_declared?.trim() || null
  if (m.framework_file_checked === undefined) return null // 옛 응답 — 모른다고 말하지 않는다
  if (file === null) {
    if (declared === null) return null
    return m.framework_file_checked ? { kind: "unknown-format" } : { kind: "not-checked" }
  }
  if (declared === null) return null
  const names = aasFrameworkNames(declared)
  if (names.length > 1 || (names.length === 1 && names[0] === file)) return null
  return {
    kind: "differs", file: frameworkWord(file), declared: frameworkWord(declared),
    declaredFrom: m.framework_declared_source === "override" ? "override" : "aas",
  }
}

/** 프레임워크 칸 곁의 짧은 표시(학습 1단계 고르기 카드). */
export const FRAMEWORK_DIFFERS_BADGE = "AAS 와 다름"

/** 상세의 설명 한 줄. */
export function frameworkNoteText(n: FrameworkNote): string {
  switch (n.kind) {
    case "differs":
      return n.declaredFrom === "override"
        ? `예전에 고친 값(${n.declared})과 모델 파일(${n.file})이 다릅니다 — AI 엔진은 모델 파일 값으로 띄웁니다`
        : `AAS 에 적힌 값(${n.declared})과 모델 파일(${n.file})이 다릅니다 — AI 엔진은 모델 파일 값으로 띄웁니다`
    case "not-checked":
      return "AAS 에 적힌 값입니다 — 모델 파일로는 아직 확인 전입니다"
    case "unknown-format":
      return "AAS 에 적힌 값입니다 — 모델 파일 꼴로는 프레임워크를 알 수 없습니다"
  }
}
