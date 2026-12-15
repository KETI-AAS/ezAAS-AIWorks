// registry 0267: PCB 기본값 — 데이터셋 머리 읽기. 열 이름은 지어낸 것만 쓴다(회사 칸 이름 없음).
import { describe, expect, it } from "vitest"

import {
  CLASS_VALUES_MAX,
  distinctValues,
  labelsFromDataset,
  LABELS_NO_TARGET,
  LABELS_NOT_CSV,
  LABELS_TARGET_MISSING,
  TASK_OF_PROBLEM,
  PCB_DEFAULT_PROBLEM,
} from "./pcb-defaults"

const csv = (text: string, name = "t.csv") => new File([text], name, { type: "text/csv" })

describe("distinctValues", () => {
  it("정수 글이면 수 순서, 빈 값 · 앞뒤 빈칸은 뺀다", () => {
    expect(distinctValues(["10", " 2", "1", "2", "", "10"])).toEqual(["1", "2", "10"])
  })
  it("정수가 아닌 글이 섞이면 글 순서", () => {
    expect(distinctValues(["b", "a", "1.5", "a"])).toEqual(["1.5", "a", "b"])
  })
})

describe("labelsFromDataset", () => {
  it("맞히는 열이 머리에 있으면 그 열의 값을 분류 값으로", async () => {
    const r = await labelsFromDataset(csv("f1,f2,y\n0.1,0.2,1\n0.3,0.4,0\n0.5,0.6,1\n"), "y")
    expect(r).toEqual({ ok: true, classValues: ["0", "1"], rows: 3 })
  })
  it("머리 앞 BOM 은 무시한다(첫 열이 맞히는 열이어도 찾음)", async () => {
    const r = await labelsFromDataset(csv("﻿y,f1\n2,0.1\n1,0.2\n"), "y")
    expect(r).toEqual({ ok: true, classValues: ["1", "2"], rows: 2 })
  })
  it("맞히는 열이 머리에 없으면 까닭", async () => {
    const r = await labelsFromDataset(csv("f1,f2\n1,2\n"), "y")
    expect(r).toEqual({ ok: false, reason: LABELS_TARGET_MISSING })
  })
  it("AAS 에 맞히는 열이 없으면 까닭", async () => {
    expect(await labelsFromDataset(csv("f1\n1\n"), " ")).toEqual({ ok: false, reason: LABELS_NO_TARGET })
  })
  it("CSV 가 아니면 까닭", async () => {
    expect(await labelsFromDataset(csv("f1\n1\n", "t.parquet"), "f1")).toEqual({ ok: false, reason: LABELS_NOT_CSV })
  })
  it(`값이 ${CLASS_VALUES_MAX}가지를 넘으면(회귀 열) 막지 않고 분류 값을 비운다`, async () => {
    const rows = Array.from({ length: CLASS_VALUES_MAX + 1 }, (_, i) => `${i},${(i * 0.37).toFixed(3)}`).join("\n")
    const r = await labelsFromDataset(csv(`f1,y\n${rows}\n`), "y")
    expect(r).toEqual({ ok: true, classValues: [], rows: CLASS_VALUES_MAX + 1 })
  })
})

describe("Task 처음 값", () => {
  it("문제 종류 → Task 글, PCB 기본값은 회귀", () => {
    expect(TASK_OF_PROBLEM.classification).toBe("Classification")
    expect(TASK_OF_PROBLEM.regression).toBe("Regression")
    expect(TASK_OF_PROBLEM[PCB_DEFAULT_PROBLEM]).toBe("Regression")
  })
})
