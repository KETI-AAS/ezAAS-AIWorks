// 올리기 방법을 바꿀 때 비우는 칸과 파일 물음의 채움(순수 · 카드 0237).
import { describe, expect, it } from "vitest"

import { judgeMaterials, type MaterialsInput } from "@/lib/register/bundle/materials"
import { droppedOnPick, stepsOf, type PathSlot } from "@/lib/register/bundle/path"
import { readReferenceFile } from "@/lib/register/bundle/reference"

const file = (name: string) => ({ name })
const picked: Record<PathSlot, { name: string } | null> = {
  zip: file("m.zip"), model: file("m.cbm"), entry: null, requirements: null, refInput: file("in.csv"), refAnswer: file("out.csv"),
}
const base: MaterialsInput = { modelFileName: null, entry: null, requirements: null, input: null, answer: null, answerPicked: false, target: "y", problem: "regression", classValues: [], aasTool: "CatBoost" }
const steps = (patch: Partial<MaterialsInput>, entryPicked = false) => {
  const i = { ...base, ...patch }
  return stepsOf({ judged: judgeMaterials(i), zipPicked: false, zipSeen: false, zipProblem: null, modelPicked: !!i.modelFileName, entryPicked, input: i.input, answerPicked: i.answerPicked, answer: i.answer })
}

describe("올리기 방법 바꾸기", () => {
  it("고른 방법이 아닌 쪽의 파일만 비운다", () => {
    expect(droppedOnPick("zip", picked, false).map((d) => d.slot)).toEqual(["model", "refInput", "refAnswer"])
    expect(droppedOnPick("files", picked, false)).toEqual([{ slot: "zip", name: "m.zip" }])
  })

  it("라벨을 채운 기준 답은 비우지 않는다", () => {
    expect(droppedOnPick("zip", picked, true).map((d) => d.slot)).toEqual(["model", "refInput"])
  })
})

describe("파일 물음의 채움", () => {
  it("실행 코드 없이 되는 모델 파일은 코드 물음이 비어도 지나가고, 필요한 파일 꼴은 코드를 골라야 지나간다", () => {
    expect(steps({ modelFileName: "m.cbm" })).toMatchObject({ weightsFile: true, entryFile: true, refInputFile: false })
    expect(steps({ modelFileName: "w.bin" })).toMatchObject({ weightsFile: true, entryFile: false })
    expect(steps({ modelFileName: "w.bin" }, true).entryFile).toBe(true)
  })

  it("실행 코드를 주면 풀리는 어긋남은 모델 파일 물음에서 막지 않고, 못 푸는 것은 막는다", () => {
    expect(steps({ modelFileName: "m.pkl", aasTool: "CatBoost" })).toMatchObject({ weightsFile: true, entryFile: false })
    expect(steps({ modelFileName: "m.onnx" }).weightsFile).toBe(false)
    expect(steps({ modelFileName: "m.txt", aasTool: "CatBoost" }).weightsFile).toBe(false)
  })

  it("기준 입력은 읽혀야 채워지고, 기준 답은 안 골라도 되지만 고르면 점검을 지나야 한다", async () => {
    const input = await readReferenceFile(new File(["a,b\n1,2\n"], "in.csv"), "기준 입력")
    const answer = await readReferenceFile(new File(["y\n1\n2\n"], "out.csv"), "기준 답")
    expect(steps({ modelFileName: "m.cbm", input })).toMatchObject({ refInputFile: true, refAnswerFile: true })
    expect(steps({ modelFileName: "m.cbm", input, answerPicked: true }).refAnswerFile).toBe(false) // 읽는 중
    expect(steps({ modelFileName: "m.cbm", input, answer, answerPicked: true }).refAnswerFile).toBe(false) // 줄 수가 다르다
    // 답이 맞아도 짝 입력이 틀렸으면 못 지나간다(검수 72)
    const one = await readReferenceFile(new File(["y\n1\n"], "out.csv"), "기준 답")
    const broken = await readReferenceFile(new File(["a,a\n1,2\n"], "in.csv"), "기준 입력")
    expect(steps({ modelFileName: "m.cbm", input, answer: one, answerPicked: true }).refAnswerFile).toBe(true)
    expect(steps({ modelFileName: "m.cbm", input: broken, answer: one, answerPicked: true }).refAnswerFile).toBe(false)
  })
})
