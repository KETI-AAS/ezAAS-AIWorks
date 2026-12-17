// 사람에게 보이는 글에서 영어 코드 · 영어 엔진 글을 걸러 내는 말. React 없음.
// 코드(prep.bad_dataset_id · INPUT_ORDER 같은 것)는 화면 글이 아니다 — data-* 속성과 브라우저 콘솔에만 남긴다(사람 12-17 「영어 문구 절대 나오면 안 되고」).

/** 엔진 줄 앞의 영어 코드 머리(예: 「INPUT_ORDER: 」)를 뗀다. */
export function plainIssue(line: string): string {
  return line.replace(/^\s*[A-Z][A-Z0-9_.]{2,}\s*:\s*/, "")
}

export const hasHangul = (text: string): boolean => /[ㄱ-ㆎ가-힣]/.test(text)

// 엔진 · 중계 · 등록 서비스가 쓰는 코드의 앞 낱말. 파일 이름(model.pkl · sensor.csv)은 데이터라 걸리지 않게 이 낱말로만 가른다.
const CODE_HEADS = "prep|http|relay|registration|training|inference|job|engine|agent|serving|model_version|request|hub|dataset_engine|train_contract|train"
const DOTTED = new RegExp(`(?<![\\w./-])(?:${CODE_HEADS})\\.[a-z0-9_]+(?![\\w])`)

/** 점으로 이은 코드(prep.bad_dataset_id · http.422 · relay.deploy_engine_unreachable)가 글 속에 있는가. */
export const hasDottedCode = (text: string): boolean => DOTTED.test(text)

/** 괄호로 감싼 코드(「… (prep.bad_dataset_id)」)와 머리 코드를 글에서 뗀다. */
function withoutCodes(text: string): string {
  return plainIssue(text)
    .replace(new RegExp(`\\s*[(（]\\s*(?:${CODE_HEADS})\\.[a-z0-9_]+\\s*[)）]`, "g"), "")
    .replace(/\s*[(（]\s*[A-Z][A-Z0-9_]{2,}\s*[)）]/g, "")
    .trim()
}

/** 사람에게 보여도 되는 우리말 글이면 코드를 뗀 글을, 아니면(영어뿐 · 코드가 안에 박힘 · 비어 있음) fallback. */
export function koreanOr<F extends string | null>(text: string | null | undefined, fallback: F): string | F {
  if (typeof text !== "string") return fallback
  const clean = withoutCodes(text)
  if (!clean || !hasHangul(clean) || hasDottedCode(clean)) return fallback
  return clean
}

/** 다시 해 보면 될 수 있는 오류의 일반 문장(까닭을 지어내지 않는다). */
export const RETRY_LINE = "요청을 처리하지 못했어요. 잠시 뒤 다시 해 주세요."
/** 다시 해도 같은 오류의 일반 문장. */
export const REFUSED_LINE = "이 요청은 처리할 수 없어요."

export const genericLine = (retryable: boolean): string => (retryable ? RETRY_LINE : REFUSED_LINE)

/** 우리말로 옮기지 못한 엔진 줄 자리에 놓는 일반 문장(까닭을 지어내지 않는다). */
export const UNTRANSLATED_LINE = "엔진의 안내 글을 우리말로 옮기지 못했어요."

/** 엔진 줄 여럿 → 사람이 읽을 줄들. 코드 머리를 떼고, 영어뿐인 줄은 일반 문장 하나로 모은다. */
export function humanLines(lines: readonly string[]): string[] {
  const out: string[] = []
  for (const line of lines) {
    const text = koreanOr(line, UNTRANSLATED_LINE)
    if (!out.includes(text)) out.push(text)
  }
  return out
}
