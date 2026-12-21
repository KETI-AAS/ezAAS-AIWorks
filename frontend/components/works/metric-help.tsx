import { CircleHelp } from "lucide-react"

export const METRIC_HELP: Record<string, string> = {
  "mAP@50": "찾은 위치가 실제 위치와 충분히 겹치는지를 포함해 검출 성능을 평균낸 값이에요. 1에 가까울수록 좋아요.",
  mIoU: "예측한 영역과 실제 영역이 얼마나 겹치는지를 클래스별로 평균낸 값이에요. 1에 가까울수록 좋아요.",
  "ROC-AUC": "정상과 이상을 구분하는 능력을 나타내요. 1에 가까울수록 좋아요.",
  "Top-1": "가장 가능성이 높다고 고른 답이 정답인 비율이에요. 1에 가까울수록 좋아요.",
  CER: "인식한 글자 중 틀린 정도를 나타내는 문자 오류율이에요. 0에 가까울수록 좋아요.",
  Precision: "모델이 결함이라고 판단한 것 중 실제 결함인 비율이에요. 높을수록 잘못된 경보가 적어요.",
  Recall: "실제 결함 중 모델이 찾아낸 비율이에요. 높을수록 놓친 결함이 적어요.",
  RMSE: "예측값과 실제값의 차이를 나타내요. 큰 오차를 더 무겁게 반영해요. 0에 가까울수록 좋아요.",
  MAE: "예측값과 실제값 차이의 평균이에요. 0에 가까울수록 좋아요.",
  MAPE: "실제값에 견준 오차 비율의 평균이에요. 0에 가까울수록 좋아요.",
  "R²": "모델이 값의 변화를 얼마나 잘 설명하는지를 나타내요. 1에 가까울수록 좋아요.",
  F1: "Precision과 Recall의 균형을 나타내는 점수예요. 높을수록 좋아요.",
}

export function MetricHelp({ label, align = "start" }: { label: string; align?: "start" | "end" }) {
  const help = METRIC_HELP[label]
  if (!help) return null

  return (
    <span className="group relative inline-flex">
      <button type="button" aria-label={`${label} 설명: ${help}`} className="inline-flex size-5 items-center justify-center rounded-full text-muted-foreground hover:bg-primary/10 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
        <CircleHelp aria-hidden className="size-4" />
      </button>
      <span role="tooltip" className={`pointer-events-none absolute top-full z-20 mt-2 w-60 max-w-[calc(100vw-3rem)] rounded-lg border border-border bg-foreground px-3 py-2 text-left text-xs leading-relaxed text-background opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 ${align === "end" ? "right-0" : "left-0"}`}>
        {help}
      </span>
    </span>
  )
}
