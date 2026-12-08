import { expect, test } from "vitest"

import { checkRows } from "./checks"
import { rangeWord, type ContractResult } from "./contract"
import { withFileRanges } from "./file-ranges"

const contract: ContractResult = {
  ok: true,
  notes: [],
  contract: {
    source: "engine", provenance: null, versionId: 1, answerShape: null, problemType: null, outputs: [],
    inputs: [
      { name: "feature_a", dtype: "float", required: true },
      { name: "feature_b", dtype: "float", required: true, trainMin: 0, trainMax: 1 },
      { name: "feature_c", dtype: "string", required: true },
    ],
  },
}

test("범위가 없는 숫자 칸에만 같은 이름의 파일 범위를 붙이고 「데이터셋 범위」 라고 부른다", () => {
  const out = withFileRanges(contract, { feature_a: [2, 5], feature_b: [9, 9], feature_c: [1, 2], other: [0, 1] })
  if (!out.ok) throw new Error("ok")
  const [a, b, c] = out.contract.inputs
  expect(a).toMatchObject({ trainMin: 2, trainMax: 5, rangeSource: "file" })
  expect(b).toBe(contract.contract.inputs[1])
  expect(c).toBe(contract.contract.inputs[2])
  expect(rangeWord([a])).toBe("데이터셋 범위")
  expect(rangeWord([b])).toBe("학습 범위")
  expect(checkRows([a], [{ feature_a: "7" }]).notices[0].message).toContain("데이터셋 범위(2 ~ 5) 밖")
  expect(withFileRanges(contract, undefined)).toBe(contract)
})
