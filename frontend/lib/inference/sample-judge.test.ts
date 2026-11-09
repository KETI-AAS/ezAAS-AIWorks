import { expect, test } from "vitest"

import type { InputField } from "./contract"
import { judgeSample } from "./sample-judge"

test("견본 열 이름이 명세와 다르면 없는 열만 알리고 행을 만들지 않는다", () => {
  const inputs: InputField[] = [
    { name: "Air temperature [K]", dtype: "float", required: true },
    { name: "Torque [Nm]", dtype: "float", required: true },
  ]
  const parsed = { headers: ["Air temperature [K]", "Torque"], rows: [["300", "40"]] }
  expect(judgeSample(inputs, parsed)).toEqual({ missing: ["Torque [Nm]"] })
  expect(judgeSample(inputs, { headers: ["Air temperature [K]", "Torque [Nm]"], rows: [["300", "40"]] })).toEqual({
    rows: [{ "Air temperature [K]": "300", "Torque [Nm]": "40" }],
  })
})
