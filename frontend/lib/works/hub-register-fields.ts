// 12-18 합침: 우리 0329 의 lib/works/register-fields.ts 를 이 이름으로 옮김 — 같은 이름을 동료 등록 화면(registry-engine/register)이 다른 꼴로 쓴다. 우리 Hub 고르기 등록 · 학습 · 목록 규칙이 쓴다.
/**
 * Registration field definitions. Option lists, accept lists and required
 * rules mirror `components/register/register-workflow.tsx` (the original
 * registration flow), so both screens stay on the same contract.
 */
import type { DataType } from "@/lib/data-source/contract"
import { taskTypes } from "@/lib/works/task-types"

export const TASK_TYPES = taskTypes as readonly string[]

export const DATA_CATEGORY_BY_TYPE: Record<DataType, string> = {
  이미지: "이미지 데이터",
  시계열: "표형 데이터",
  "정형 데이터": "표형 데이터",
  텍스트: "텍스트 데이터",
  오디오: "오디오 데이터",
  비디오: "영상 데이터",
  멀티모달: "기타 데이터",
}

/** Registration exposes only two visibility levels. */
export const VISIBILITY_OPTIONS = ["공개", "비공개"] as const
export type Visibility = (typeof VISIBILITY_OPTIONS)[number]

export const KEYWORD_SUGGESTIONS = ["제조", "불량", "예측", "센서", "검사", "공정"]

export const MODEL_WEIGHTS_ACCEPT = ".pth,.pt,.safetensors"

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
  "표형 데이터": ["공정 데이터", "센서 데이터", "진동 데이터", "시계열 데이터", "품질 데이터"],
  "오디오 데이터": ["음성 데이터", "설비 소음 데이터", "환경음 데이터"],
  "영상 데이터": ["검사 영상", "공정 영상", "CCTV 영상"],
  "텍스트 데이터": ["문서 데이터", "로그 데이터", "자연어 데이터"],
  "구조화 데이터": ["메타데이터", "이벤트 데이터", "트랜잭션 데이터"],
  "기타 데이터": ["센서 데이터", "공정 데이터", "복합 데이터"],
}

/** Same mapping as the original flow: derived from AAS `Metadata.Filetype`. */
export function dataCategoryFromFileType(fileType: string) {
  const n = fileType.trim().toLowerCase().split(/[./\\]/).filter(Boolean).pop() || ""
  if (["png", "jpg", "jpeg", "bmp", "gif", "tif", "tiff", "webp"].includes(n)) return "이미지 데이터"
  if (["csv", "tsv", "xls", "xlsx", "parquet"].includes(n)) return "표형 데이터"
  if (["wav", "mp3", "flac", "aac", "ogg"].includes(n)) return "오디오 데이터"
  if (["mp4", "avi", "mov", "mkv", "webm"].includes(n)) return "영상 데이터"
  if (["txt", "md", "pdf", "doc", "docx", "json", "jsonl", "xml", "yaml", "yml"].includes(n)) return "텍스트 데이터"
  return "기타 데이터"
}

export function fileExtension(name: string) {
  const dot = name.lastIndexOf(".")
  return dot >= 0 ? name.slice(dot).toLowerCase() : ""
}

export function accepts(accept: string, name: string) {
  return accept.split(",").map((a) => a.trim().toLowerCase()).includes(fileExtension(name))
}

export type DatasetForm = {
  title: string
  task: string
  visibility: Visibility
  summary: string
  keywords: string[]
}

export type ModelForm = {
  title: string
  task: string
  visibility: Visibility
  summary: string
  keywords: string[]
}

export const emptyDataset = (): DatasetForm => ({ title: "", task: "", visibility: "공개", summary: "", keywords: [] })
export const emptyModel = (): ModelForm => ({
  title: "",
  task: "",
  visibility: "공개",
  summary: "",
  keywords: [],
})

export type AttachedFile = { name: string; size: number }
export type FieldErrors = Record<string, string>

const TITLE_MAX = 100

export function validateDataset(f: DatasetForm, file: AttachedFile | undefined, dataCategory?: string): FieldErrors {
  const e: FieldErrors = {}
  if (!f.title.trim()) e.title = "제목을 입력해 주세요."
  else if (f.title.trim().length > TITLE_MAX) e.title = `제목은 ${TITLE_MAX}자 이내로 입력해 주세요.`
  if (!f.task) e.task = "적용 Task를 선택해 주세요."
  if (!f.summary.trim()) e.summary = "개요를 입력해 주세요."
  if (f.keywords.length === 0) e.keywords = "키워드를 1개 이상 추가해 주세요."
  if (!file) e.file = "데이터셋 파일을 올려 주세요."
  if (!dataCategory) e.dataCategory = "데이터 카테고리를 선택해 주세요."
  return e
}

export function validateModel(f: ModelForm, file: AttachedFile | undefined): FieldErrors {
  const e: FieldErrors = {}
  if (!f.title.trim()) e.title = "제목을 입력해 주세요."
  else if (f.title.trim().length > TITLE_MAX) e.title = `제목은 ${TITLE_MAX}자 이내로 입력해 주세요.`
  if (!f.task) e.task = "적용 Task를 선택해 주세요."
  if (!f.summary.trim()) e.summary = "개요를 입력해 주세요."
  if (f.keywords.length === 0) e.keywords = "키워드를 1개 이상 추가해 주세요."
  if (!file) e.file = "모델 가중치 파일을 올려 주세요."
  return e
}

/** Ordered required fields per group, used for readiness counts and focus order. */
export function requiredFields(group: "model" | "dataset") {
  if (group === "dataset")
    return [
      { key: "title", label: "제목" },
      { key: "file", label: "데이터셋 파일" },
      { key: "dataCategory", label: "데이터 카테고리" },
      { key: "task", label: "적용 Task" },
      { key: "summary", label: "개요" },
      { key: "keywords", label: "키워드" },
    ]
  return [
    { key: "title", label: "제목" },
    { key: "file", label: "모델 가중치 파일" },
    { key: "task", label: "적용 Task" },
    { key: "summary", label: "개요" },
    { key: "keywords", label: "키워드" },
  ]
}
