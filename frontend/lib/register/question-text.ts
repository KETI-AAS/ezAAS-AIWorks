// 등록 2 단계 물음마다의 제목 · 「계약서에서의 뜻」 한 줄 · 단추 · 띠 글. React 없음. 글은 이 한 곳에만 둔다(카드 0224 시안 「화면 글」 표 그대로).
// 모두 한글이다 — 고유명사(파일 형식 · 도구 이름)만 예외. 내부 코드는 화면에 쓰지 않는다.
import { baseModelWords } from "@/lib/register/base-model"
import { modalityWord, problemWord } from "@/lib/register/code-words"
import { FIELD_NAME, SOURCE_WORDS } from "@/lib/register/field-names"
import { parseOutputNames } from "@/lib/register/inference-fields"
import { DATASET_NAME_RULE } from "@/lib/register/prefill"
import type { GroupBand, GroupId, ModelPath, QuestionId } from "@/lib/register/question-flow"
import { FIELDS, type FieldDef, type FieldId } from "@/lib/register/step2-fields"

export const STEP2_HEAD = {
  title: "정보 입력 — 모델을 돌릴 계약서를 만듭니다",
  help: "AAS 가 밝힌 것을 확인하고, 모델 파일로 증명하고, 학습 데이터셋으로 대조합니다. 한 번에 한 물음씩 묻습니다.",
} as const

export const GROUP_LABEL: Record<GroupId, string> = { aas: "AAS", model: "모델", dataset: "데이터셋", pair: "공개 범위" }

export const BUTTON_TEXT = {
  prev: "이전",
  next: "다음",
  skip: "넘기기",
  edit: "고치기",
  confirmAas: "이 AAS 로 등록합니다",
  review: "입력 내용 검토",
} as const

/** 띠 한 칸의 글: 「AAS 완료」 · 「모델 · 물음 2 / 4」 · 「데이터셋」. */
export function bandText(b: GroupBand): string {
  const name = GROUP_LABEL[b.group]
  if (b.state === "done") return `${name} 완료`
  if (b.state === "current") return `${name} · 물음 ${b.position} / ${b.total}`
  return name
}

export type QuestionText = { title: string; help: string }

export const QUESTION_TEXT: Record<Exclude<QuestionId, "D3">, QuestionText> = {
  A1: {
    title: "이 AAS 로 등록합니까",
    help: "Hub 에서 가져온 값이라 여기서는 고치지 않습니다. 도구가 실제 파일과 다르면 등록 뒤 모델 상세에서 맞춥니다.",
  },
  A2: {
    title: "모델 입력 모달리티 (Input modality)",
    help: "계약서에 들어가 AI 엔진이 추론 입력을 받는 형식을 정합니다. AAS 에 적혀 있으면 그 값으로 잠깁니다.",
  },
  A3: {
    title: "표의 타깃 열과 모델이 내놓는 답의 이름은 무엇입니까",
    help: "타깃 열은 학습 스키마의 정답 자리입니다. 출력 이름은 모델이 내놓는 답의 항목 이름과 같아야 하며, 데이터셋 파일과 대조합니다.",
  },
  A4: {
    title: "분류입니까, 회귀입니까",
    help: "분류는 정해진 값 가운데 하나를 맞히고, 회귀는 숫자를 예측합니다. 지금 AI 엔진의 추론 · 학습이 다루는 것이 이 둘이라 둘 중에서 고릅니다.",
  },
  M1: {
    title: "모델 파일을 어떻게 올립니까",
    help: "이 서비스는 모델을 늘 켜 두지 않고 필요할 때 깨웁니다. 그래서 등록 때 한 번 띄워, 준 입력을 넣고 답이 나오는지 봅니다. 기준 답을 주면 그 답과 같은지도 확인합니다.",
  },
  MZ: {
    title: "묶음(zip)을 올려 주세요",
    help: "실행 코드 · 모델 · 기준 입력이 있어야 합니다. 이름이 entry.py · model/ · reference/input.json 이 아니면 올린 뒤 파일마다 역할을 골라 주세요. 기준 답은 선택입니다.",
  },
  MF: {
    title: "모델 파일을 올려 주세요",
    help: "추론 요청이 오면 AI 엔진이 이 파일로 답합니다.",
  },
  ME: {
    title: "직접 만든 실행 코드가 있습니까",
    help: "없으면 넘기세요 — 표 모델 넷(CatBoost · XGBoost · LightGBM · scikit-learn)은 실행 코드를 화면이 넣습니다.",
  },
  MR: {
    title: "더 필요한 라이브러리가 있습니까",
    help: "올린 실행 코드가 기준 실행 환경에 없는 패키지를 쓰면 목록을 올려 주세요. 없으면 넘기세요.",
  },
  MI: {
    title: "기준 입력을 올려 주세요",
    help: "등록 때 모델을 한 번 띄워 이 입력을 넣어 봅니다.",
  },
  MO: {
    title: "기준 답이 있으면 올려 주세요",
    help: "기준 입력에 나와야 하는 답입니다(선택). 주면 모델이 낸 답과 맞대어 「확인됨」 이 됩니다.",
  },
  M2: {
    title: "모델을 만든 파이썬 버전은 무엇입니까",
    help: "실행 환경을 정하는 계약 값입니다. AAS 에 적혀 있으면 그 값을 쓰고, 없으면 여기서 고릅니다.",
  },
  M3: {
    title: "이 모델을 무엇이라 부릅니까",
    help: "제목은 모델 목록 · 상세에 보입니다. 홈 · 목록의 분류 · 회귀 배지는 AAS 묶음에서 고른 문제 유형을 따릅니다.",
  },
  M4: {
    title: "모델 소개",
    help: "저장되어 상세에 보입니다. 개요는 500자, 키워드는 10개 · 30자까지입니다.",
  },
  D1: {
    title: "이 모델을 학습한 데이터셋 파일을 올려 주세요",
    help: "계약서의 대조 재료입니다. 서버에 보관되어 공개 때 모델과 함께 내려받고, 다음 물음에서 AAS · 모델과 맞춰 봅니다. 파일 형식은 가리지 않습니다.",
  },
  D2: {
    // 입력 모달리티(A2)와 같은 이름이라 두 번 묻는 것처럼 보이던 것(0256 감사 14) — 이 물음은 데이터셋의 종류다
    title: "데이터셋 종류 (Category)",
    help: "카테고리는 올린 데이터셋 파일의 형식에서 정해집니다(모르는 형식이면 AAS 파일 형식 칸). 세부 유형은 데이터의 구체적인 성격이며 등록 때 서버에 저장됩니다.",
  },
  P1: {
    title: "AI 페어 공개 범위 (Visibility)",
    help: "이 AI 페어(모델 · AAS · 데이터셋)를 통째로 공개할지 비공개로 둘지 고릅니다. 고른 값이 모델과 데이터셋에 함께 적용됩니다.",
  },
  D4: {
    title: "데이터셋 소개",
    help: "개요 · 키워드는 등록 뒤 따로 저장되며, 실패해도 등록은 됩니다. 데이터셋의 태스크는 앞서 고른 문제 유형을 따릅니다.",
  },
}

/** 물음마다 칸 위 짧은 이름(답한 줄의 앞머리). */
export const QUESTION_NAME: Record<Exclude<QuestionId, "D3">, string> = {
  A1: "고른 AAS",
  A2: "입력 모달리티",
  A3: "타깃 열 · 출력 이름",
  A4: "문제 유형",
  M1: "올리기 방법",
  MZ: "묶음(zip)",
  MF: "모델 파일",
  ME: "실행 코드",
  MR: "라이브러리 목록",
  MI: "기준 입력",
  MO: "기준 답",
  M2: "파이썬 버전",
  M3: "제목",
  M4: "모델 소개",
  D1: "데이터셋 파일",
  D2: "데이터 모달리티",
  D4: "데이터셋 소개",
  P1: "AI 페어 공개 범위",
}

/** 고른 것에 따라 달라지는 물음 글: 모델 패키지가 아니면 M1 은 파일을 바로 묻고, 실행 코드가 꼭 필요한 파일이면 ME 는 올려 달라고 한다. */
export type QuestionState = { packaged: boolean; entryNeeded: boolean; autoInput: boolean }

export function questionText(id: Exclude<QuestionId, "D3">, s: QuestionState): QuestionText {
  if (id === "M1" && !s.packaged) return { ...QUESTION_TEXT.M1, title: "모델 파일을 올려 주세요" }
  if (id === "ME" && s.entryNeeded) return { title: "실행 코드(entry.py)를 올려 주세요", help: "이 모델 파일은 실행 코드가 있어야 돕니다." }
  if (id === "MI" && s.autoInput) {
    return { title: "기준 입력을 확인해 주세요", help: "올린 데이터셋 파일의 첫 줄에서 채웠습니다. 등록 때 모델을 한 번 띄워 이 입력을 넣어 봅니다. 다르면 칸을 고쳐 주세요." }
  }
  return QUESTION_TEXT[id]
}

/** 자동 채움 표의 글(0237 B-①). */
export const autoRowName = (row: number) => `${row + 1}번째 줄`
export const autoRowsLine = (rows: number) => `기준 입력은 데이터셋 파일 앞 ${rows}줄입니다 — 줄 수는 기준 답을 따릅니다`
export function autoSource(target: string, targetFound: boolean, edited: number): string {
  const dropped = targetFound ? `타깃 열 〈${target}〉 은 뺐습니다` : `타깃 열 〈${target}〉 이 파일에 없어 모든 열을 담았습니다 — 타깃 열 물음을 확인해 주세요`
  return `${SOURCE_WORDS.datasetFile} · ${dropped}${edited > 0 ? ` · 직접 고친 칸 ${edited}개` : ""}`
}

export const questionName = (id: Exclude<QuestionId, "D3">, s: Pick<QuestionState, "packaged">): string =>
  id === "M1" && !s.packaged ? "모델 파일" : QUESTION_NAME[id]

/** 칸 하나의 글(카드 0225). 칸 목록(step2-fields)의 text · textarea · select · keywords 칸마다 한 줄. custom 칸 중 모델 재료 셋(0226)의 글도 여기 두고, 나머지 custom 칸(추론 · 잠긴 값)의 글은 그리는 쪽에 둔다.
 *  label 칸 이름 · placeholder 비었을 때 보이는 글 · help 칸 아래 설명 · rule 저장 상한 한 줄(상한을 넘으면 같은 자리에 까닭이 나온다). */
export type FieldText = { label: string; placeholder?: string; help?: string; rule?: string }

export const FIELD_TEXT: Partial<Record<FieldId, FieldText>> = {
  file: {
    label: FIELD_NAME.modelFile,
    help: "깨울 대상입니다 — 등록 때 한 번 띄워 보고, 추론 요청이 오면 이 파일로 답합니다.",
    rule: "CatBoost .cbm · XGBoost .ubj .json · LightGBM .txt · scikit-learn .joblib .pkl",
  },
  refInput: {
    label: FIELD_NAME.refInput,
    help: "띄운 모델에 넣어 볼 몇 줄입니다 — 이 표의 열이 추론 · 학습의 입력 칸이 됩니다.",
    rule: "csv 또는 json(줄 목록) · 첫 줄은 열 이름 · 64 KiB 까지 — 예(csv): 첫 줄 temp,speed · 다음 줄 21.5,300",
  },
  refAnswer: {
    label: FIELD_NAME.refAnswer,
    help: "그 입력에 나와야 하는 답입니다(선택) — 주면 모델이 낸 답과 맞대어 확인합니다.",
    rule: "csv 또는 json · 입력과 같은 줄 수 · 타깃 열이 있어야 합니다 — 예(csv): 첫 줄 yield · 다음 줄 0.93",
  },
  title: { label: FIELD_NAME.title, placeholder: "모델 제목을 입력해 주세요", help: "등록한 모델의 이름입니다 — 모델 목록과 상세에 보입니다." },
  // 태스크는 묻지 않는다(step2-fields 의 derived) — 칸 글은 목록 시험이 요구하는 이름뿐이다
  task: { label: FIELD_NAME.task },
  license: {
    label: FIELD_NAME.visibility,
    help: "AI 페어 전체(모델 · AAS · 데이터셋)에 함께 적용됩니다. 비공개면 파일은 등록한 사람만 내려받습니다 — 목록 · 상세 · 추론 · 학습에서는 가리지 않습니다. 이미 있는 모델의 새 버전은 처음 고른 값을 따르고, 로그인이 생기기 전까지는 이름으로만 가립니다.",
  },
  summary: { label: FIELD_NAME.summary, placeholder: "모델의 목적과 활용 방식을 설명해 주세요", rule: "500자까지 저장합니다 — 모델 상세에 그대로 보입니다." },
  keywords: { label: FIELD_NAME.keywords, help: "입력하거나 기존 키워드를 눌러 모델에 추가해 주세요.", rule: "10개까지 · 하나는 30자까지 저장합니다." },
  dsDetailType: { label: FIELD_NAME.datasetDetailType, placeholder: "세부 유형 선택", help: "카테고리에 맞는 데이터의 구체적인 성격을 선택해 주세요." },
  // 칸 이름이 물음 제목(데이터셋 소개)과 헷갈려 그 글이 이름으로 저장되던 것(0256 감사 11): 「데이터셋 이름」 · 파일 이름으로 미리 채움 · 칸 글과 같은 값은 막음
  dsTitle: { label: FIELD_NAME.datasetName, placeholder: "데이터셋 이름을 입력해 주세요", help: "AAS 에 데이터셋 이름이 없어 이 이름이 새 데이터셋의 이름이 됩니다 — 처음 값은 데이터셋 파일 이름입니다.", rule: DATASET_NAME_RULE },
  dsSummary: {
    label: FIELD_NAME.summary,
    placeholder: "데이터셋의 내용과 활용 목적을 설명해 주세요",
    help: "데이터셋이 무엇이고 어디에 쓰는지 적는 칸입니다 — 이 데이터셋을 처음 등록한 사람의 개요가 상세에 보입니다.",
    rule: "500자까지 저장합니다.",
  },
  dsKeywords: { label: FIELD_NAME.keywords, help: "데이터셋 상세에 보이고 목록 검색에 걸립니다 — 이 데이터셋을 처음 등록한 사람의 키워드가 남습니다.", rule: "10개까지 · 하나는 30자까지 저장합니다." },
}

/** 칸 설명이 쓰는 안내 글(한 곳). */
export const NOTE_TEXT = {
  asYetNothing: "—",
  aasTreeSummary: "AAS 자세한 정보",
  aasTreeHelp: "1단계와 같은 트리입니다. 읽기만 합니다.",
  assetTypeSummary: FIELD_NAME.assetType,
  assetTypeHelp: "기본은 모델 패키지입니다. .zip 으로 올리는 패키지 · 어댑터 · 실행 그래프만 등록할 수 있습니다.",
  // 등록 못 하는 유형은 목록에 남기되 꺼 두고 이 글을 붙인다(3 단계에서야 막히던 것 — 0256 감사 15)
  assetTypeNotYet: "아직 등록 못 함",
  // 기준 답 열 ↔ 출력 이름이 다를 때 한 번 눌러 바꾸는 단추(0256 감사 6)
  applyAnswerOutputs: "출력 이름을 기준 답 열로 바꾸기",
  // zip 묶음 meta.json 이 앞 답과 다를 때(0256 감사 5)
  zipMetaHead: "묶음 meta.json 의 값이 앞에서 적은 값과 다릅니다 — AI 엔진은 묶음 값을 먼저 씁니다",
  applyZipMeta: "앞 답을 묶음 meta.json 값으로 바꾸기",
  classHint: "이 데이터셋의 클래스 이름",
  pythonMissing: "AAS 에 파이썬 버전이 없습니다 — 모델을 만든 버전을 골라 주세요. 고르기 전에는 다음으로 갈 수 없습니다",
  pythonPlaceholder: "파이썬 버전 선택",
  limitsTitle: "무엇이 되고 안 되나",
  pathZip: "묶음(zip)이 있음",
  pathZipHelp: "실행 코드 · 모델 · 기준 입력(· 기준 답)을 zip 하나로 이미 묶어 둔 경우",
  zipRolesHelp: "「표준 이름」은 화면이 알아본 파일, 「선택됨」은 직접 고른 파일입니다. 이름이 다르면 파일마다 역할을 골라 주세요 — 표준 이름으로 바꿔 담아 보냅니다.",
  zipStandard: "표준 이름",
  zipRole: "역할",
  zipUnsent: "보내지 않음",
  pathFiles: "파일을 하나씩",
  pathFilesHelp: "모델 파일부터 차례로 올리면 화면이 묶음을 만듭니다",
  entryLabel: "실행 코드(entry.py)",
  entryHelp: "load(model_dir) 가 predict(rows) 를 가진 것을 돌려줘야 합니다.",
  requirementsLabel: "필요한 패키지(requirements.txt)",
  requirementsHelp: "기준 실행 환경에 없는 패키지만 적습니다 — 없으면 비워 두세요.",
  entryAfter: "다음 물음에서 올려 주세요",
  entryToRun: "직접 만든 실행 코드(entry.py)로 돌리려면 다음 물음에서 올려 주세요",
  autoColumn: "열 이름",
  autoReading: "데이터셋 파일의 첫 줄을 읽는 중입니다",
  autoGapHelp: "글 칸이 있는 데이터는 「실행 코드」 물음에서 entry.py 를 올려야 합니다",
  notInHub: "Hub 자료에 없음",
  notInAas: "AAS 에 적히지 않음",
  noFileType: "AAS 에 파일 형식이 없습니다 — 세부 유형을 골라 주세요",
  modalityMissing: "AAS 에 모달리티가 없습니다 — 직접 골라 주세요",
  targetMissing: "AAS 에 타깃 열이 없습니다 — 직접 적어 주세요",
  outputsMissing: "AAS 에 출력 이름이 없습니다 — 직접 적어 주세요",
  labelsMissing: "AAS 에 라벨이 없습니다 — 모델이 내는 라벨을 적어 주세요",
  noAnswer: "기준 답이 없으면 모델이 답을 내는지만 보고 값은 맞대지 않습니다 — 「추론 가능(답 대조 안 함)」 으로 보입니다",
  answerAutoRule: "기준 답은 이 기준 입력에 대한 모델 출력이어야 합니다 — 없으면 넘기세요",
  answerSkip: "넘김",
  answerUpload: "기준 답 올리기",
  answerPairAsk: "이 답과 짝인 기준 입력 파일로 바꾸세요 — 지금 기준 입력은 데이터셋 파일 앞 줄이라 이 답의 입력이 아닐 수 있습니다",
  answerKeepsLabels: "이 답 파일에서 라벨을 채웠습니다 — 「제거」 하면 라벨 칸도 비워집니다",
  answerPairBack: "기준 입력 파일을 「제거」 하면 데이터셋 파일 앞 줄로 다시 채웁니다",
  answerPairFinal: "기준 입력은 데이터셋 파일에서 채웠는데 기준 답을 올렸습니다 — 그 입력에 대한 모델 출력이 아니면 업로드 검사가 실패합니다",
  labelsFromAnswerHelp: "라벨을 모르고 기준 답 파일이 있으면 골라 주세요 — 타깃 열의 값을 뽑아 채웁니다. 뒤의 「기준 답」 물음과 같은 파일입니다.",
  labelsFilled: "기준 답에 나온 값만 담았습니다 — 빠진 라벨이 있으면 더 적어 주세요",
  labelsInAnswer: "기준 답에 나온 값",
  labelsNotRead: "기준 답의 타깃 열에서 라벨을 뽑지 못했습니다 — 직접 적어 주세요",
  datasetRead: "고른 파일",
  datasetReadHelp: "파일을 고르면 행 · 열을 읽어 보입니다. AAS · 모델과 맞대어 보지는 않습니다.",
} as const

/** 답한 줄에 보일 값들. 화면이 값에서 만들어 넘긴다. */
export type AnswerValues = {
  aasName: string
  modality: string
  outputTarget: string
  outputNames: string
  problem: string
  classValues: string
  modelFileName: string
  /** 모델 패키지에서 고른 올리기 방법(다른 자산 유형 · 아직이면 "") */
  modelPath?: ModelPath | ""
  zipName?: string
  entryName?: string
  requirementsName?: string
  refInputName?: string
  refAnswerName?: string
  pythonVersion: string
  title: string
  /** 바탕 모델 답(0259) — AAS 가 준 이름이거나 사람이 답한 값 */
  baseModel?: string
  modelVisibility: string
  modelKeywords: string
  datasetFileName: string
  datasetDetailType: string
  datasetTitle: string
}

const keywordCount = (keywords: string) => keywords.split(",").map((k) => k.trim()).filter(Boolean).length

/** 답한 물음 한 줄의 글(물음 이름 뒤에 붙는다). 칸이 비었으면 「—」. 목록에서 끈 칸의 값은 싣지 않는다(list 는 시험이 끈 목록을 넣어 볼 때만). */
export function answerLine(id: QuestionId, v: AnswerValues, list: readonly FieldDef[] = FIELDS): string {
  const dash = NOTE_TEXT.asYetNothing
  const on = (field: FieldId) => list.some((f) => f.id === field && f.enabled)
  switch (id) {
    case "A1":
      return v.aasName || dash
    case "A2":
      return v.modality ? modalityWord(v.modality) : dash
    case "A3": {
      const names = parseOutputNames(v.outputNames).join(" · ")
      return [v.outputTarget.trim(), names].filter(Boolean).join(" / ") || dash
    }
    case "A4": {
      if (!v.problem) return dash
      const values = parseOutputNames(v.classValues).join(" · ")
      return v.problem === "classification" && values ? `${problemWord(v.problem)} · ${values}` : problemWord(v.problem)
    }
    case "M1":
      if (v.modelPath) return v.modelPath === "zip" ? NOTE_TEXT.pathZip : NOTE_TEXT.pathFiles
      return v.modelFileName || dash
    case "MZ":
      return v.zipName || dash
    case "MF":
      return v.modelFileName || dash
    case "ME":
      return v.entryName || "고르지 않음"
    case "MR":
      return v.requirementsName || "고르지 않음"
    case "MI":
      return v.refInputName || dash
    case "MO":
      return v.refAnswerName || "없음 — 답 대조 안 함"
    case "M2":
      return on("pyVer") ? v.pythonVersion || "고르지 않음" : dash
    case "M3": {
      const base = on("baseModel") ? baseModelWords(v.baseModel) : ""
      return [on("title") ? v.title.trim() : "", base && `바탕 모델 ${base}`].filter(Boolean).join(" · ") || dash
    }
    case "M4":
      return on("keywords") ? `키워드 ${keywordCount(v.modelKeywords)}개` : dash
    case "D1":
      return v.datasetFileName || dash
    case "D2":
      return (on("dsDetailType") && v.datasetDetailType) || dash
    case "D4":
      return (on("dsTitle") && v.datasetTitle.trim()) || (on("dsSummary") ? "개요 · 키워드" : dash)
    case "P1":
      return (on("license") && v.modelVisibility) || dash
    case "D3":
      return dash
  }
}

/** 칸이 채워진 상태의 낱말(카드 0253). 「파일 확인됨」 은 고른 파일의 화면 점검이다 — 올리기 판정 「확인됨」 과 다르다. */
export const FILL_WORDS = { checked: "파일 확인됨", picked: "선택됨", checking: "확인 중", error: "오류", typed: "입력됨" } as const

/** 칸마다 이름(0250 「찬 것 · 남은 것」 줄) — 칸을 짚는 모든 칸이 한 줄씩 있다(FIELD_TEXT 는 글 칸만이라 따로). */
export const FIELD_LABEL: Record<FieldId, string> = {
  aasConfirm: "AAS 확인",
  modality: FIELD_NAME.modality,
  outputTarget: FIELD_NAME.target,
  outputNames: FIELD_NAME.outputNames,
  problem: FIELD_NAME.problem,
  classValues: FIELD_NAME.classValues,
  file: FIELD_NAME.modelFile,
  assetType: FIELD_NAME.assetType,
  baseModel: FIELD_NAME.baseModel,
  bundleZip: "묶음 (zip)",
  weights: FIELD_NAME.modelFile,
  entry: NOTE_TEXT.entryLabel,
  requirements: NOTE_TEXT.requirementsLabel,
  refInput: FIELD_NAME.refInput,
  refAnswer: FIELD_NAME.refAnswer,
  pyVer: FIELD_NAME.python,
  title: FIELD_NAME.title,
  task: FIELD_NAME.task,
  license: FIELD_NAME.visibility,
  summary: FIELD_NAME.summary,
  keywords: FIELD_NAME.keywords,
  dsFile: FIELD_NAME.datasetFile,
  dsCategory: FIELD_NAME.datasetCategory,
  dsDetailType: FIELD_NAME.datasetDetailType,
  dsFileRead: NOTE_TEXT.datasetRead,
  dsTitle: FIELD_NAME.datasetName,
  dsSummary: FIELD_NAME.summary,
  dsKeywords: FIELD_NAME.keywords,
}

/** 접힘 줄의 칸 이름: 모델 패키지면 M1 의 칸은 파일이 아니라 올리기 방법을 고르는 칸이다(파일은 묶음 · 모델 파일 칸이 따로 센다). */
export const tallyLabel = (id: FieldId, packaged: boolean): string => (id === "file" && packaged ? QUESTION_NAME.M1 : FIELD_LABEL[id])

/** 2 단계 위 띠 아래 접힘 줄(0250). */
export const TALLY_TEXT = {
  head: (filled: number, total: number) => `필수 칸 ${total}개 중 ${filled}개 찼습니다`,
  left: (n: number) => (n === 0 ? "남은 칸 없음" : `남은 칸 ${n}개`),
  skipped: (n: number) => `비워 둔 선택 칸 ${n}개`,
  filled: "찼음",
  missing: "남음",
  skippedWord: "비워 둠",
  help: "지금 고른 올리기 방법에서 묻는 칸만 셉니다.",
} as const
