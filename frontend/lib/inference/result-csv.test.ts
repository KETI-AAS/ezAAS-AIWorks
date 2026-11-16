import { expect, test } from "vitest"

import type { OutputField } from "./contract"
import { labelName, pickName, probabilityHeadNote, resultCsvText } from "./result-csv"

const named = (labelNames: OutputField["labelNames"]): OutputField => ({ name: "t", kind: "value", labelNames })

test("이름은 ko → en → und 순으로 고르고, 값 글은 수 · 글 모두 같은 글로 맞춘다", () => {
  const o = named({ "1": { und: "failure", ko: "고장" }, "0": { en: "ok", und: "u" }, "2": { und: "기타" } })
  expect(labelName(o, 1)).toBe("고장")
  expect(labelName(o, "1")).toBe("고장")
  expect(labelName(o, "1.0")).toBeNull()
  expect(labelName(o, 1.5)).toBeNull()
  expect(labelName(o, null)).toBeNull()
  expect(labelName(o, 0)).toBe("ok")
  expect(labelName(o, 2)).toBe("기타")
  expect(pickName({ fr: "x" })).toBeNull()
  // 이름 표가 없으면 지금 순번 길 그대로
  expect(labelName({ name: "t", kind: "label", labels: ["a", "b"] }, 1)).toBe("b")
})

test("CSV 는 이름 표가 있는 칸에 이름 칸을 더하고, 이름 표가 없으면 옛 머리줄 그대로다", () => {
  const withNames = [named({ "1": { ko: "고장" } })]
  const text = resultCsvText({ outputs: withNames, records: [{ t: 1 }, { t: 0 }] })
  expect(text).toBe("줄,t,t_이름\r\n1,1,고장\r\n2,0,\r\n")
  const plain: OutputField[] = [{ name: "t", kind: "value" }]
  expect(resultCsvText({ outputs: plain, records: [{ t: 1 }] })).toBe("줄,t\r\n1,1\r\n")
})

test("= 로 시작하는 이름은 CSV 에서 앞에 ' 가 붙는다", () => {
  const text = resultCsvText({ outputs: [named({ "1": { und: "=1+1" } })], records: [{ t: 1 }] })
  expect(text).toBe("줄,t,t_이름\r\n1,1,'=1+1\r\n")
})

test("확률 칸 머리는 같은 계약의 이름 표에서 값의 이름을 찾고, 없으면 값 글로 말한다", () => {
  const target = named({ "1": { ko: "고장" } })
  const prob: OutputField = { name: "p", kind: "probability", probabilityOf: "1" }
  expect(probabilityHeadNote(prob, [target, prob])).toBe(" — 「고장」 확률")
  expect(probabilityHeadNote(prob, [prob])).toBe(" — 「1」 의 확률")
  expect(probabilityHeadNote(target, [target, prob])).toBeNull()
})
