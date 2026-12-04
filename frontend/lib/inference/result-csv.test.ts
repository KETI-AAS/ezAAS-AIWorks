import { expect, test } from "vitest"

import type { OutputField } from "./contract"
import { answerDiff, columnHelp, labelName, pickName, probabilityHeadNote, probabilitySubject, resultCsvText, signedText } from "./result-csv"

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

test("칸 뜻 한 줄: 명세에 있는 것만 — 확률은 정해진 값일 확률, 없으면 없다고 말한다", () => {
  const label: OutputField = { name: "y", kind: "value", labels: ["O", "P"] }
  expect(columnHelp(label, [label])).toBe("모델이 예측한 값 · 가능한 값 O, P")
  const of: OutputField = { name: "probability", kind: "probability", probabilityOf: "1" }
  expect(columnHelp(of, [of])).toBe("예측과 상관없이 「1」일 확률")
  const bare: OutputField = { name: "probability", kind: "probability" }
  expect(columnHelp(bare, [bare])).toBe("어느 값의 확률인지 명세에 없음")
  expect(probabilitySubject(bare, [bare])).toBeNull()
  expect(columnHelp({ ...bare, description: "p of failure" }, [bare])).toBe("명세 설명: p of failure")
  expect(columnHelp({ name: "v", kind: "value" }, [])).toBe("")
})

test("정답을 주면 첫 출력 칸 바로 뒤에 정답 · 오차 칸이 붙고, 오차는 반올림하지 않으며 정답이 비면 빈 칸이다", () => {
  const outputs: OutputField[] = [{ name: "load_ratio", kind: "value" }, { name: "note", kind: "value" }]
  const records = [{ load_ratio: 72.5, note: "a" }, { load_ratio: 70, note: "b" }, { load_ratio: 1, note: "c" }]
  const text = resultCsvText({ outputs, records, answers: ["72", "", "x"] })
  expect(text).toBe("줄,load_ratio,정답,오차(예측−정답),note\r\n1,72.5,72,0.5,a\r\n2,70,,,b\r\n3,1,x,,c\r\n")
  // 정답을 안 주면 옛 머리줄 그대로
  expect(resultCsvText({ outputs, records })).toBe("줄,load_ratio,note\r\n1,72.5,a\r\n2,70,b\r\n3,1,c\r\n")
})

test("오차는 예측 − 정답이고, 예측이 수가 아니거나 정답을 못 읽으면 null 이며, 0 보다 크면 + 를 붙여 보인다", () => {
  expect(answerDiff(72.418, "72.100")).toBeCloseTo(0.318, 10)
  expect(answerDiff(71, 71.5)).toBe(-0.5)
  expect(answerDiff("72", 70)).toBeNull()
  expect(answerDiff(72, "  ")).toBeNull()
  expect(answerDiff(72, undefined)).toBeNull()
  expect(signedText(0.5)).toBe("+0.5")
  expect(signedText(-0.5)).toBe("-0.5")
  expect(signedText(0)).toBe("0")
})
