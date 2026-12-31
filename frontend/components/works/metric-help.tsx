"use client"

import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip"
import { CircleHelp } from "lucide-react"
import { useState } from "react"

type Help = { name: string; formula?: string; text: string }

// 지표 설명. 키는 normKey() 로 맞춘 이름(소문자 · 기호 뺌) — DB 이름(rmse · mape(%) · r2)과 화면 이름(RMSE · MAPE(%) · R²)이 같은 칸을 찾는다.
// formula 의 y = 실제값, ŷ = 예측값, n = 평가한 데이터 건수.
const HELP: Record<string, Help> = {
  mae: { name: "MAE (평균 절대 오차)", formula: "Σ|y − ŷ| ÷ n", text: "예측값과 실제값의 차이(절댓값)를 평균한 값입니다. 실제값과 같은 단위를 가집니다. 값이 작을수록 예측이 정확합니다. y: 실제값, ŷ: 예측값, n: 데이터 수." },
  mse: { name: "MSE (평균 제곱 오차)", formula: "Σ(y − ŷ)² ÷ n", text: "예측값과 실제값의 차이를 제곱하여 평균한 값입니다. 차이를 제곱하므로 오차가 큰 데이터의 영향이 커집니다. 값이 작을수록 예측이 정확합니다. y: 실제값, ŷ: 예측값, n: 데이터 수." },
  rmse: { name: "RMSE (평균 제곱근 오차)", formula: "√( Σ(y − ŷ)² ÷ n )", text: "MSE의 제곱근으로, 실제값과 같은 단위를 가집니다. 오차를 제곱하여 계산하므로 오차가 큰 데이터의 영향이 MAE보다 큽니다. 값이 작을수록 예측이 정확합니다. y: 실제값, ŷ: 예측값, n: 데이터 수." },
  mape: { name: "MAPE (평균 절대 백분율 오차)", formula: "Σ|(y − ŷ) ÷ y| ÷ n × 100", text: "실제값 대비 오차의 비율(%)을 평균한 값입니다. 단위가 다른 데이터끼리도 비교할 수 있습니다. 실제값이 0에 가까운 데이터가 있으면 값이 매우 커질 수 있습니다. 값이 작을수록 예측이 정확합니다. y: 실제값, ŷ: 예측값, n: 데이터 수." },
  r2: { name: "R² (결정 계수)", formula: "1 − Σ(y − ŷ)² ÷ Σ(y − ȳ)²", text: "실제값의 변동 중 모델이 설명하는 비율입니다. 1이면 모든 값을 정확히 예측한 것이고, 0이면 실제값의 평균으로 예측한 것과 같은 수준입니다. 값이 1에 가까울수록 좋습니다. y: 실제값, ŷ: 예측값, n: 데이터 수. ȳ: 실제값의 평균." },
  accuracy: { name: "Accuracy (정확도)", formula: "정답으로 예측한 수 ÷ 전체 데이터 수", text: "전체 데이터 중 정답을 맞힌 비율입니다. 클래스별 데이터 수가 크게 다르면 성능을 정확히 나타내지 못할 수 있습니다. 값이 클수록 좋습니다." },
  precision: { name: "Precision (정밀도)", formula: "TP ÷ (TP + FP)", text: "양성(예: 결함)으로 예측한 데이터 중 실제로 양성인 비율입니다. 값이 클수록 잘못 판정한 경우가 적습니다. TP: 양성을 양성으로 예측한 수, FP: 음성을 양성으로 예측한 수." },
  recall: { name: "Recall (재현율)", formula: "TP ÷ (TP + FN)", text: "실제 양성 데이터 중 양성으로 예측한 비율입니다. 값이 클수록 놓친 경우가 적습니다. TP: 양성을 양성으로 예측한 수, FN: 양성을 음성으로 예측한 수." },
  f1: { name: "F1 점수", formula: "2 × P × R ÷ (P + R)", text: "Precision(P)과 Recall(R)의 조화 평균입니다. 두 값이 모두 클 때 높게 나타납니다. 값이 클수록 좋습니다." },
  f1macro: { name: "F1 (macro)", formula: "클래스별 F1 점수의 평균", text: "클래스마다 F1 점수를 계산한 뒤 같은 비중으로 평균한 값입니다. 데이터 수가 적은 클래스도 동일하게 반영됩니다. 값이 클수록 좋습니다." },
  rocauc: { name: "ROC-AUC", formula: "ROC 곡선 아래 면적", text: "판정 기준값을 바꿔 가며 그린 ROC 곡선 아래의 면적입니다. 양성과 음성을 구분하는 능력을 나타냅니다. 0.5는 무작위로 판정한 수준이며, 1에 가까울수록 좋습니다." },
  map50: { name: "mAP@50", formula: "클래스별 AP의 평균 (IoU ≥ 0.5)", text: "예측 영역과 실제 영역의 겹침 비율(IoU)이 0.5 이상이면 정답으로 보고, 클래스별 평균 정밀도(AP)를 구해 평균한 값입니다. 1에 가까울수록 좋습니다." },
  miou: { name: "mIoU", formula: "클래스별 IoU의 평균, IoU = 교집합 면적 ÷ 합집합 면적", text: "예측 영역과 실제 영역의 겹침 비율(IoU)을 클래스별로 구해 평균한 값입니다. 1에 가까울수록 좋습니다." },
  top1: { name: "Top-1 정확도", formula: "1순위 예측이 정답인 수 ÷ 전체 데이터 수", text: "가장 높은 확률로 예측한 클래스가 정답인 비율입니다. 1에 가까울수록 좋습니다." },
  cer: { name: "CER (문자 오류율)", formula: "(대체 + 삭제 + 삽입 글자 수) ÷ 정답 글자 수", text: "인식 결과를 정답과 같게 만들기 위해 수정해야 하는 글자 수의 비율입니다. 0에 가까울수록 좋습니다." },
  logloss: { name: "Log Loss (로그 손실)", formula: "−Σ log(p) ÷ n", text: "정답 클래스에 대해 예측한 확률(p)의 로그값을 평균하여 부호를 바꾼 값입니다. 정답에 낮은 확률을 준 경우 값이 커집니다. 0에 가까울수록 좋습니다. n: 데이터 수." },
}
const ALIAS: Record<string, string> = { auc: "rocauc", f1score: "f1", map: "map50", map05: "map50", top1accuracy: "top1", acc: "accuracy" }

function normKey(label: string): string {
  const k = label.toLowerCase().replace("²", "2").replace(/\(%\)|%/g, "").replace(/[^a-z0-9]/g, "")
  return ALIAS[k] ?? k
}

export function metricHelpOf(label: string): Help {
  return HELP[normKey(label)] ?? { name: label, text: "학습 엔진이 제공한 지표입니다. 산출 방법 설명이 등록되어 있지 않습니다." }
}

/**
 * 지표 이름 옆 (?) — 커서를 대거나 누르거나 키보드로 옮겨 가면 산출 방법을 보인다. 어떤 지표든 나온다(모르는 지표는 그렇다고 말한다).
 * 설명은 body 로 포털해 띄운다: 감싼 카드가 overflow-hidden 이어도 잘리지 않고, 화면 끝에 닿으면 위로 뒤집거나 옆으로 밀려 화면 안에 머문다.
 */
export function MetricHelp({ label, align = "start" }: { label: string; align?: "start" | "end" }) {
  const help = metricHelpOf(label)
  const spoken = `${help.name} 설명: ${help.formula ? `계산식 ${help.formula}. ` : ""}${help.text}`
  const [open, setOpen] = useState(false)

  return (
    <TooltipPrimitive.Root open={open} onOpenChange={setOpen}>
      <TooltipPrimitive.Trigger
        closeOnClick={false}
        onClick={() => setOpen(true)}
        render={<button type="button" aria-label={spoken} />}
        className="inline-flex size-5 cursor-help items-center justify-center rounded-full text-muted-foreground hover:bg-primary/10 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <CircleHelp aria-hidden className="size-4" />
      </TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Positioner side="bottom" align={align} sideOffset={8} collisionPadding={12} className="isolate z-50">
          <TooltipPrimitive.Popup className="flex w-72 max-w-[calc(100vw-1.5rem)] flex-col gap-1.5 rounded-lg border border-border bg-foreground px-3 py-2.5 text-left text-xs leading-relaxed font-normal text-background shadow-lg transition-opacity data-ending-style:opacity-0 data-starting-style:opacity-0">
            <span className="font-semibold">{help.name}</span>
            {help.formula && <span className="rounded bg-background/15 px-2 py-1 font-mono text-[11px]">{help.formula}</span>}
            <span>{help.text}</span>
          </TooltipPrimitive.Popup>
        </TooltipPrimitive.Positioner>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  )
}

/** 화면에 쓸 짧은 이름(rmse → RMSE, r2 → R²). 모르는 지표는 받은 이름 그대로. */
export function metricShortName(label: string): string {
  const h = HELP[normKey(label)]
  return h ? h.name.split(" (")[0].replace(/ (점수|정확도)$/, "") : label
}
