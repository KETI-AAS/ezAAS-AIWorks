// 「영어 화면 글 0」 시험이 같이 읽는 예외 목록 한 곳(0183 계획 「규칙」). 시험 파일이 아니다.
// 예외는 셋뿐이다: 알고리즘 이름 · 라이브러리와 제품 이름 · AAS 규격 낱말. 더해서 숫자 뒤 바이트 단위 기호와 「AI 엔진」 의 AI.
// 일반 낱말(소제목 · 꼬리표 · 단추)은 예외가 아니다 — 화면 글을 한글로 바꾼다.

export const ALGORITHMS = ["CatBoost", "XGBoost", "LightGBM", "RMSE", "ROC-AUC"]
export const LIBRARIES_AND_PRODUCTS = ["AIWorks", "Python", "scikit-learn", "ONNX", "PyTorch", "TensorFlow", "Keras"]
export const AAS_WORDS = ["AASX", "AAS"]

// ── 아래는 모두에게 주지 않는다. 모으기 전부터 그 낱말을 빼던 시험만 골라 넣는다(다른 시험으로 넓히지 않는다).
export const SERVICE_NAME = ["Registry"] // 어긋남 판 안내 글의 서비스 이름
export const TEXT_FORMATS = ["CSV", "JSON"] // 파일 형식 이름
export const PARQUET_FORMAT = ["Parquet"]
export const FORMAT_VALUES = ["csv", "parquet"] // 엔진이 준 형식 값이 데이터셋 줄에 그대로 실린다
export const MENU_AI = ["AI"] // 메뉴 이름 「AI 모델」 · 「AI 데이터셋」 · 「AI 페어」 의 AI

// 칸 이름의 영어 병기(사람 12-07 「한국어 기술 용어 (English)」). 괄호째 정한 것만 뺀다 — 괄호 밖 영어는 그대로 잡는다.
export const GLOSSES = ["Inference input", "Feature", "Accuracy", "Precision", "Recall", "F1", "Macro F1", "ROC-AUC", "RMSE", "MAE", "MAPE", "R²", "Upload check", "Security scan", "Nameplate check", "Training schema", "Registry version", "Dataset version", "Modality", "Problem type"]

/** [정규식 원문, 바꿀 글] — 브라우저 안(page.evaluate)에도 그대로 넘길 수 있게 글자로 둔다. */
export type StripRule = [pattern: string, replacement: string]

const EDGE = "[A-Za-z0-9_]" // 낱말 가운데 조각은 지우지 않는다(AINAMEPLATE 의 AI 따위)
const escaped = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

export function stripRules(extra: readonly string[] = []): StripRule[] {
  const words = [...ALGORITHMS, ...LIBRARIES_AND_PRODUCTS, ...AAS_WORDS, ...extra].sort((a, b) => b.length - a.length)
  return [
    [`\((?:${GLOSSES.map(escaped).join("|")})\)`, " "],
    [`(?<!${EDGE})AI(?= 엔진)`, " "],
    [`(\\d) ?[KMG]B(?!${EDGE})`, "$1 "],
    [`(?<!${EDGE})(?:${words.map(escaped).join("|")})(?!${EDGE})`, " "],
  ]
}

/** 화면 글에서 예외를 지운 나머지. 여기 남은 라틴 낱말은 화면 글의 영어다. */
export const stripProperNouns = (text: string, extra: readonly string[] = []): string =>
  stripRules(extra).reduce((rest, [pattern, replacement]) => rest.replace(new RegExp(pattern, "g"), replacement), text)
