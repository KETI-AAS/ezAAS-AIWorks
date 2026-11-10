import { expect, test } from "vitest"

import type { InputContractView } from "@/lib/de/client"
import { displayKindOf } from "./answer-shape"
import { readContractFromDe } from "./de/read-contract"
import { formatOutput } from "./result-registry"

test("확률 칸: 이름이 probability 이거나 뜻에 「확률」이 들면 % 로 보이고 값은 그대로, 그 밖은 값 그대로", () => {
  expect(displayKindOf("probability", null)).toBe("probability")
  expect(displayKindOf("score", "고장 확률")).toBe("probability")
  expect(displayKindOf("machine_failure", "고장 여부 0/1")).toBe("value")
  expect(displayKindOf("Machine failure", "Machine failure prediction (0/1)")).toBe("value")
  expect(displayKindOf("probability_raw", null)).toBe("value")

  // 판 50 꼴 명세: 출력 둘(machine_failure · probability). 읽은 계약이 표시 종류를 그대로 실어 나른다.
  const spec: InputContractView = {
    ai_model_version_id: 50,
    prepared: true,
    modality: "tabular",
    problem_type: "binary_classification",
    features: [{ name: "torque_nm", dtype: "float", is_required: true }],
    input_contract: null,
    output_contract: {
      element: "object",
      outputs: [
        { name: "machine_failure", meaning: "고장 여부(0/1)" },
        { name: "probability", meaning: "고장 확률" },
      ],
    },
    provenance: "real",
  }
  const r = readContractFromDe(spec, null, 50)
  if (!r.ok) throw new Error("ok 여야 한다")
  expect(r.contract.outputs.map((o) => [o.name, o.kind])).toEqual([
    ["machine_failure", "value"],
    ["probability", "probability"],
  ])
  expect(formatOutput(r.contract.outputs[1], 0.0123)).toBe("1.2%")
  expect(formatOutput(r.contract.outputs[0], 1)).toBe("1")
})
