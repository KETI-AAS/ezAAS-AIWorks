/**
 * 자산 등록 칸 정의(ver2 등록 화면과 같은 칸). 사람이 고르는 칸(데이터 카테고리 · 적용 Task)은 AAS 값을 한 번 더 확인받는 칸이다.
 * 저장: 모델 제목 → ai_model.name · 적용 Task → ai_model.task_type · 개요 → ai_model.description · 키워드 → ai_model.tags · 공개 범위 → ai_model.license
 *       데이터셋 제목 → ai_dataset.name · 개요 → ai_dataset.description · 키워드 → ai_dataset.tags · 공개 범위 → ai_dataset.license (등록 뒤 dataset-card)
 * 데이터셋 적용 Task 칸은 두지 않는다(ai_dataset.task_type 은 AAS 문제 종류로 서비스가 채운다). 데이터 카테고리는 고른 낱말 그대로 ai_dataset.data_category 에 저장한다(서비스 dataset_card.py 가 같은 목록으로 검사한다).
 * 개요 · 키워드 상한은 등록 서비스(services/registry-engine/app/model_card.py)와 같다.
 */
import { DE_MODEL_FILE_EXTENSIONS, isDeployEngineModelFile, isZipName } from "@/lib/api/model-bundle"
import { taskTypes, type DataType } from "@/lib/works/ver2-registry-data"

export const TASK_TYPES = taskTypes as readonly string[]

export const DATA_CATEGORY_BY_TYPE: Record<DataType, string> = {
  이미지: "이미지 데이터",
  시계열: "표",
  "정형 데이터": "표",
  텍스트: "텍스트 데이터",
  오디오: "오디오 데이터",
  비디오: "영상 데이터",
  멀티모달: "기타 데이터",
}

/** 공개 범위 두 단계. 등록 서비스 낱말은 public · private. */
export const VISIBILITY_OPTIONS = ["공개", "비공개"] as const
export type Visibility = (typeof VISIBILITY_OPTIONS)[number]
export const VISIBILITY_VALUE: Record<Visibility, "public" | "private"> = { 공개: "public", 비공개: "private" }

export const KEYWORD_SUGGESTIONS = ["제조", "불량", "예측", "센서", "검사", "공정"]

export const SUMMARY_MAX = 500
export const KEYWORDS_MAX = 10
export const KEYWORD_MAX_CHARS = 30

/** 데이터 카테고리 고르기 목록. 서비스 dataset_card.py DATA_CATEGORIES 와 같아야 한다. */
export const DATA_CATEGORIES = ["이미지 데이터", "표", "오디오 데이터", "영상 데이터", "텍스트 데이터", "기타 데이터"] as const

/** 등록할 수 있는 모델 파일: 배포 엔진이 받는 ML 파일 하나 또는 모델 패키지(.zip). */
export const MODEL_FILE_ACCEPT = [...DE_MODEL_FILE_EXTENSIONS, ".zip"].join(",")

export const DATASET_ACCEPT = [
  ".zip", ".tar", ".gz", ".tgz",
  ".csv", ".tsv", ".parquet", ".xlsx", ".xls",
  ".json", ".jsonl", ".txt", ".xml", ".yaml", ".yml",
  ".png", ".jpg", ".jpeg", ".webp", ".tif", ".tiff",
  ".wav", ".flac", ".mp3", ".ogg",
  ".mp4", ".avi", ".mov", ".mkv", ".webm",
  ".npy", ".npz",
].join(",")

export const DETAIL_TYPES_BY_CATEGORY: Record<string, string[]> = {
  "이미지 데이터": ["검사 이미지", "제품 이미지", "결함 이미지", "열화상 이미지"],
  "표": ["공정 데이터", "센서 데이터", "진동 데이터", "시계열 데이터", "품질 데이터"],
  "오디오 데이터": ["음성 데이터", "설비 소음 데이터", "환경음 데이터"],
  "영상 데이터": ["검사 영상", "공정 영상", "CCTV 영상"],
  "텍스트 데이터": ["문서 데이터", "로그 데이터", "자연어 데이터"],
  "기타 데이터": ["센서 데이터", "공정 데이터", "복합 데이터"],
}

/** Same mapping as the original flow: derived from AAS `Metadata.Filetype`. */
export function dataCategoryFromFileType(fileType: string) {
  const n = fileType.trim().toLowerCase().split(/[./\\]/).filter(Boolean).pop() || ""
  if (["png", "jpg", "jpeg", "bmp", "gif", "tif", "tiff", "webp"].includes(n)) return "이미지 데이터"
  if (["csv", "tsv", "xls", "xlsx", "parquet"].includes(n)) return "표"
  if (["wav", "mp3", "flac", "aac", "ogg"].includes(n)) return "오디오 데이터"
  if (["mp4", "avi", "mov", "mkv", "webm"].includes(n)) return "영상 데이터"
  if (["txt", "md", "pdf", "doc", "docx", "json", "jsonl", "xml", "yaml", "yml"].includes(n)) return "텍스트 데이터"
  return "기타 데이터"
}

type CardForm = { title: string; visibility: Visibility; summary: string; keywords: string[] }
export type DatasetForm = CardForm & { dataCategory: string }
export type ModelForm = CardForm & { task: string }

export const emptyDataset = (): DatasetForm => ({ title: "", visibility: "공개", summary: "", keywords: [], dataCategory: "" })
export const emptyModel = (): ModelForm => ({ title: "", task: "", visibility: "공개", summary: "", keywords: [] })

export type FieldErrors = Record<string, string>

const TITLE_MAX = 100

function cardErrors(f: CardForm): FieldErrors {
  const e: FieldErrors = {}
  if (!f.title.trim()) e.title = "제목을 입력해 주세요."
  else if (f.title.trim().length > TITLE_MAX) e.title = `제목은 ${TITLE_MAX}자 이내로 입력해 주세요.`
  if (!f.summary.trim()) e.summary = "개요를 입력해 주세요."
  else if (f.summary.trim().length > SUMMARY_MAX) e.summary = `개요는 ${SUMMARY_MAX}자 이내로 입력해 주세요.`
  if (f.keywords.length === 0) e.keywords = "키워드를 1개 이상 추가해 주세요."
  else if (f.keywords.length > KEYWORDS_MAX) e.keywords = `키워드는 ${KEYWORDS_MAX}개까지 넣을 수 있어요.`
  return e
}

export function validateDataset(f: DatasetForm, file: File | null): FieldErrors {
  const e = cardErrors(f)
  if (!file) e.file = "데이터셋 파일을 올려 주세요."
  if (!f.dataCategory) e.dataCategory = "데이터 카테고리를 선택해 주세요."
  return e
}

export function validateModel(f: ModelForm, file: File | null): FieldErrors {
  const e = cardErrors(f)
  if (!f.task) e.task = "적용 Task를 선택해 주세요."
  if (!file) e.file = "모델 파일을 올려 주세요."
  else if (!isZipName(file.name) && !isDeployEngineModelFile(file.name))
    e.file = `지원하지 않는 형식이에요. ${DE_MODEL_FILE_EXTENSIONS.join(" · ")} 파일 하나 또는 모델 패키지(.zip)를 올려 주세요.`
  return e
}

/** 그룹별 필수 칸(작성 현황 수 · 첫 빈 칸으로 옮기는 순서). ver2 와 같다. */
export function requiredFields(group: "model" | "dataset") {
  if (group === "dataset")
    return [
      { key: "title", label: "제목" },
      { key: "file", label: "데이터셋 파일" },
      { key: "dataCategory", label: "데이터 카테고리" },
      { key: "summary", label: "개요" },
      { key: "keywords", label: "키워드" },
    ]
  return [
    { key: "title", label: "제목" },
    { key: "file", label: "모델 파일" },
    { key: "task", label: "적용 Task" },
    { key: "summary", label: "개요" },
    { key: "keywords", label: "키워드" },
  ]
}
