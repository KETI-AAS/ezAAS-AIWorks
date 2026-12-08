import { expect, test } from "vitest"

import type { RegResult, TrainContractSynced } from "./client"
import { trainContractText } from "./train-contract-text"

const ok = (status: TrainContractSynced["status"], notice: string | null = null): RegResult<TrainContractSynced> => ({
  ok: true,
  data: { ai_model_version_id: 1, status, notice },
})

test("학습 계약 맞추기 결과가 다섯 경우 글로 바뀐다", () => {
  const rows: [RegResult<TrainContractSynced>, string][] = [
    [ok("written"), "학습에 필요한 입력 · 출력 정보를 데이터셋 등록 버전에 적었습니다"],
    [ok("unchanged"), "학습에 필요한 입력 · 출력 정보가 이미 같습니다"],
    [ok("not_judged"), "추론 준비 판정 전이라 적지 않았습니다"],
    [ok("skipped", "train_contract.no_dataset"), "학습에 필요한 입력 · 출력 정보를 적지 않았습니다 — 이 판에 정해진 데이터셋이 없습니다"],
    [ok("skipped", "train_contract.from_the_future"), "학습에 필요한 입력 · 출력 정보를 적지 않았습니다 — train_contract.from_the_future"],
    [{ ok: false, error: { status: 404, code: "registration.not_found", message: "x" } }, "학습에 필요한 입력 · 출력 정보를 맞추지 못했습니다 — registration.not_found"],
  ]
  for (const [r, text] of rows) expect(trainContractText(r)).toBe(text)
})
