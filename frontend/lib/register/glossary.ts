// 등록 2단계에서 낯선 말을 풀어 주는 용어 풀이. 칸 이름 열쇠는 field-names.ts 의 FIELD_NAME 과 같고, 추론 정보 묶음만 `inference` 를 더한다.
// term 은 사람이 그대로 검색할 수 있는 정식 용어, body 는 마우스를 올리거나 초점을 둘 때 보이는 한두 문장이다. React 를 모르는 잎 파일.

import { FIELD_NAME } from "./field-names"

export type Term = { term: string; body: string }

type Key = keyof typeof FIELD_NAME | "inference"

export const GLOSSARY = {
  inference: {
    term: "추론 스키마 (Inference schema · Signature)",
    body: "이 모델이 추론 요청에서 무엇을 받고(입력 칸과 형식) 무엇을 돌려주는지(출력 이름과 형식)를 적은 규격이에요. MLflow 에서는 시그니처(Signature)라고 불러요.",
  },
  modality: { term: "모달리티 (Modality)", body: "모델이 받는 데이터의 종류예요. 정형(표) · 이미지 · 소리 · 텍스트 등이 있어요." },
  target: { term: "타깃 열 (Target column)", body: "데이터셋에서 모델이 맞히도록 학습한 열이에요. 추론할 때 입력에서는 빠져요." },
  outputNames: { term: "출력 이름 (Output name)", body: "추론 응답에서 모델의 답이 담기는 칸 이름이에요." },
  problem: { term: "문제 유형 (Problem type)", body: "분류(Classification)는 정해진 라벨 중 하나를, 회귀(Regression)는 숫자 값을 내요." },
  classValues: { term: "라벨 (Class label)", body: "분류 모델이 낼 수 있는 값의 목록이에요." },
  modelFile: { term: "모델 파일 (Model artifact)", body: "학습을 마친 모델을 저장한 파일이에요. 예: LightGBM .txt · XGBoost .json · CatBoost .cbm · scikit-learn .joblib" },
  zipFile: { term: "모델 묶음 (Model bundle · zip)", body: "실행 코드(entry.py) · 패키지 목록(requirements.txt) · 설명(meta.json) · 모델 파일(model/) · 기준 입력과 답(reference/)을 한 zip 에 담은 것이에요." },
  refInput: { term: "기준 입력 (Reference input · Input example)", body: "등록할 때 모델을 한 번 실행해 볼 입력 줄이에요. 따로 올리지 않으면 ① 데이터셋의 앞 줄에서 맞히는 열을 뺀 것으로 채워요. MLflow 의 input_example 과 같은 것이에요." },
  refAnswer: { term: "기준 답 (Expected output)", body: "선택 항목이에요. 기준 입력에 모델이 내야 하는 답이에요. 주면 실제 답과 맞대 보고, 다르면 추론 준비가 안 돼요. 주지 않아도 등록 · 추론은 되지만, 그때는 AI 엔진이 답이 줄 수만큼 왔는지만 보고 값이 맞는지는 확인하지 않아요. 데이터셋의 정답 열로는 대신할 수 없어요 — 모델을 만든 분이 같은 입력으로 뽑은 예측 값이어야 해요." },
  task: { term: "태스크 (Task)", body: "모델이 하는 일의 종류예요. 예: 분류 · 객체 탐지 · 이상 탐지 · 예측." },
  category: { term: "데이터 카테고리 (Data category)", body: "데이터셋의 큰 종류예요. 데이터셋 파일 확장자로 미리 골라 둬요." },
  detailType: { term: "세부 유형 (Subtype)", body: "데이터 카테고리 안의 작은 갈래예요. 고르지 않아도 돼요." },
  visibility: { term: "AI 페어 공개 범위 (Visibility)", body: "AAS · 모델 · 데이터셋 한 짝(AI 페어)을 다른 사람에게 보일지 정해요. 셋에 함께 적용돼요." },
  datasetRead: { term: "읽은 결과 (Read result)", body: "올린 데이터셋 파일을 화면이 읽어서 알아낸 것이에요. 행(Row)은 한 건의 데이터, 열(Column)은 항목이에요. AAS 에 적힌 입력 열(Input features)과 맞히는 열(Target)이 파일에 있는지 맞대 봐요." },
  modelMatch: { term: "AAS 와 대조 (Cross-check with AAS)", body: "모델 파일에서 읽어낸 값을 AAS 에 적힌 값과 항목별로 맞대는 표예요. 파일 안을 읽을 수 없는 형식(.cbm · .pkl · .pth 등)은 맞대지 못했다고 그대로 보여요. 그런 것은 등록 뒤 서빙 시험(Serving test)에서 AI 엔진이 확인해요." },
  servingPackage: { term: "서빙 묶음 (Serving package)", body: "AI 엔진이 모델을 띄워 추론 요청에 답하려고 받는 파일 묶음(zip)이에요. 실행 코드(entry.py) · 패키지 목록(requirements.txt) · 설명(meta.json) · 모델 파일(model/) · 기준 입력과 답(reference/)이 들어 있어요. 위 칸을 바꾸면 바로 바뀌어요." },
  directUpload: { term: "직접 올리기 (Manual upload)", body: "기준 입력 · 기준 답 파일을 직접 만들어 올리는 길이에요. 보통은 ① 데이터셋에서 자동으로 채우므로 쓰지 않아도 돼요." },
  python: { term: "파이썬 버전 (Python version)", body: "모델을 실행할 환경의 파이썬 버전이에요." },
  baseModel: { term: "기반 모델 (Base model)", body: "이 모델이 전이 학습(Transfer learning)으로 출발한 원래 모델이에요." },
  // 0343 12-23: 파이썬이 아닌 모델의 서빙 길. 도구별 내보내기는 onnx.ai/supported-tools · onnxmltools README · CatBoost · MathWorks · Tribuo · python-dlpy 문서로 확인한 것만 적는다.
  onnxExport: {
    term: "ONNX 로 내보내기 (Export to ONNX)",
    body: "ONNX 는 프레임워크에 묶이지 않는 공통 모델 파일 형식이에요. 파이썬이 아닌 도구로 만든 모델도 ONNX 로 내보내 .onnx 파일로 올리면 AI 엔진이 ONNX 런타임(ONNX Runtime)으로 돌려요. 숫자 표 입력(Tabular) 모델만 되고, 이미지 · 소리 입력은 아직 안 돼요. MATLAB: exportONNXNetwork(딥러닝 망만) · Java: Tribuo(일부 모델) · SAS: DLPy(SAS Viya 딥러닝 모델) · R: 공식 목록에 없어 지원이 제한적이에요. 파이썬 도구: PyTorch torch.onnx.export · TensorFlow · Keras tf2onnx · scikit-learn skl2onnx · LightGBM · XGBoost onnxmltools · CatBoost save_model(format=\"onnx\").",
  },
} as const satisfies Partial<Record<Key, Term>>

export type GlossaryKey = keyof typeof GLOSSARY

const KEY_OF_LABEL = new Map<string, GlossaryKey>(
  (Object.keys(GLOSSARY) as GlossaryKey[]).flatMap((key) => (key in FIELD_NAME ? [[FIELD_NAME[key as keyof typeof FIELD_NAME], key] as const] : [])),
)

/** 칸 이름 글자(FIELD_NAME 의 값)로 풀이 열쇠를 찾는다. 풀이가 없는 칸이면 null. */
export function glossaryKeyOfLabel(label: string): GlossaryKey | null {
  return KEY_OF_LABEL.get(label) ?? null
}
