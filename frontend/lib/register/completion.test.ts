import { describe, expect, it } from "vitest"

import { registerChecklist } from "@/lib/register/completion"
import { datasetStepComplete, registerGate, type GateInput } from "@/lib/register/old-flow"

const full: GateInput = {
  source: "hub",
  hubKey: "501",
  assetType: "package",
  assetLabel: "모델 패키지",
  fileName: "m.zip",
  datasetFileName: "data.csv",
  title: "모델",
  task: "Classification",
  inference: { modality: "tabular", outputTarget: "label", outputNames: ["label", "prob_P"], problem: "classification", classValues: ["O", "P"] },
}
const inf = (patch: Partial<GateInput["inference"]>): GateInput => ({ ...full, inference: { ...full.inference, ...patch } })

// 같은 입력을 registerGate 와 칸 목록에 넣는다: 「등록」 이 켜지는 것 = 모든 칸이 찬 것.
const TABLE: [string, GateInput][] = [
  ["다 참", full],
  ["견본 출처", { ...full, source: "sample" }],
  ["출처 없음", { ...full, source: null }],
  ["허브 키 null", { ...full, hubKey: null }],
  ["허브 키 빈 글", { ...full, hubKey: "" }],
  ["허브 키 undefined", { ...full, hubKey: undefined }],
  ["가중치 유형(.zip 못 받음)", { ...full, assetType: "weights", assetLabel: "가중치" }],
  ["어댑터 유형(.zip 받음)", { ...full, assetType: "adapter", assetLabel: "어댑터" }],
  ["실행 그래프 유형(.zip 받음)", { ...full, assetType: "graph", assetLabel: "실행 그래프" }],
  ["컨테이너 유형", { ...full, assetType: "container", assetLabel: "컨테이너" }],
  ["파일 없음", { ...full, fileName: null }],
  ["파일 빈 글", { ...full, fileName: "" }],
  ["파일 .tar", { ...full, fileName: "m.tar" }],
  ["파일 대문자 .ZIP", { ...full, fileName: "M.ZIP" }],
  ["제목 공백", { ...full, title: "   " }],
  ["제목 빈 글", { ...full, title: "" }],
  ["Task 없음", { ...full, task: "" }],
  ["입력 종류 없음", inf({ modality: "" })],
  ["입력 종류 공백", inf({ modality: "  " })],
  ["맞히는 열 없음", inf({ outputTarget: "" })],
  ["출력 이름 없음", inf({ outputNames: [] })],
  ["출력 이름 공백뿐", inf({ outputNames: [" ", ""] })],
  ["출력 이름에 콜론", inf({ outputNames: ["a:b"] })],
  ["출력 이름 겹침", inf({ outputNames: ["a", "a"] })],
  ["출력 이름 128자 넘음", inf({ outputNames: ["x".repeat(129)] })],
  ["출력 이름 128자", inf({ outputNames: ["x".repeat(128)] })],
  ["문제 종류 없음", inf({ problem: "" })],
  ["문제 종류 공백", inf({ problem: " " })],
  ["분류인데 분류 값 없음", inf({ classValues: [] })],
  ["분류 값 겹침", inf({ classValues: ["O", "O"] })],
  ["분류 값 64자 넘음", inf({ classValues: ["y".repeat(65)] })],
  ["회귀 · 분류 값 없음", inf({ problem: "regression", classValues: [] })],
  ["회귀 · 분류 값 있음(무시)", inf({ problem: "regression", classValues: ["O", "O"] })],
  ["회귀 · 출력 이름 없음", inf({ problem: "regression", outputNames: [] })],
  ["여럿 빠짐", { ...full, source: null, fileName: null, title: "", task: "", inference: { modality: "", outputTarget: "", outputNames: [], problem: "", classValues: [] } }],
]

describe("등록 화면 오른쪽 패널: 칸 목록", () => {
  for (const [name, input] of TABLE) {
    it(`${name}: 모든 칸이 찬 것 = registerGate 가 ok`, () => {
      const c = registerChecklist(input)
      expect(c.ready, name).toBe(registerGate(input).ok)
      expect(c.done + c.missing.length).toBe(c.total)
      expect(c.items.filter((it) => it.done).length).toBe(c.done)
      expect(c.ready).toBe(c.missing.length === 0)
    })
  }

  it("다 차면 n/m 이 m/m 이고 분류면 m 은 열 (분류 값 포함)", () => {
    const c = registerChecklist(full)
    expect(c).toMatchObject({ done: 10, total: 10, ready: true })
    expect(c.items.map((it) => it.key)).toEqual(["aas", "assetType", "file", "title", "task", "modality", "target", "names", "problem", "classValues"])
  })

  it("회귀면 분류 값 칸이 목록에서 빠져 m 이 아홉이다", () => {
    const c = registerChecklist(inf({ problem: "regression", classValues: [] }))
    expect(c).toMatchObject({ done: 9, total: 9, ready: true })
    expect(c.items.some((it) => it.key === "classValues")).toBe(false)
  })

  it("문제 종류를 아직 안 골랐으면 분류 값 칸도 남은 것으로 센다", () => {
    const c = registerChecklist(inf({ problem: "", classValues: ["O"] }))
    expect(c.missing.map((it) => it.key)).toEqual(["problem", "classValues"])
  })

  it("빠진 칸만 missing 에 오고 순서는 화면 흐름(AAS → 유형 → 파일 → 제목 → Task → 추론 칸) 그대로다", () => {
    const c = registerChecklist({ ...full, source: null, fileName: null, task: "", inference: { ...full.inference, outputTarget: "" } })
    expect(c.missing.map((it) => it.key)).toEqual(["aas", "file", "task", "target"])
    expect(c).toMatchObject({ done: 6, total: 10, ready: false })
  })

  it("AAS 칸은 1 단계에 있고 나머지는 모델 정보에 있다", () => {
    const where = Object.fromEntries(registerChecklist(full).items.map((it) => [it.key, it.where]))
    expect(where.aas).toBe("pick")
    for (const [k, w] of Object.entries(where)) if (k !== "aas") expect(w, k).toBe("model")
  })

  it("입력을 바꿔 가며 훑어도 어디서든 ready = gate ok 이다", () => {
    const sources: GateInput["source"][] = ["hub", "sample", null]
    const keys = ["501", "", null]
    const types = ["package", "weights", "graph"]
    const files = ["m.zip", "m.pt", null]
    const titles = ["t", " "]
    const tasks = ["Classification", ""]
    const problems = ["classification", "regression", ""]
    const names = [["a"], [], ["a:b"]]
    const values = [["O"], [], ["O", "O"]]
    let n = 0
    for (const source of sources)
      for (const hubKey of keys)
        for (const assetType of types)
          for (const fileName of files)
            for (const title of titles)
              for (const task of tasks)
                for (const problem of problems)
                  for (const outputNames of names)
                    for (const classValues of values) {
                      const i: GateInput = { ...full, source, hubKey, assetType, fileName, title, task, inference: { ...full.inference, problem, outputNames, classValues } }
                      expect(registerChecklist(i).ready).toBe(registerGate(i).ok)
                      n++
                    }
    expect(n).toBe(3 * 3 * 3 * 3 * 2 * 2 * 3 * 3 * 3)
  })
})

describe("등록 화면 오른쪽 패널: 2 단계 데이터셋 필수 칸", () => {
  const dsFull = { title: "데이터", detailType: "표", task: "Classification", visibility: "공개", summary: "개요", keywords: "a" }
  const keys = ["dsTitle", "dsDetailType", "dsTask", "dsLicense", "dsSummary", "dsKeywords"]

  it("데이터셋을 주면 여섯 칸이 AAS 칸 바로 뒤에 더해져 n/16 이 된다", () => {
    const c = registerChecklist(full, dsFull)
    expect(c).toMatchObject({ done: 16, total: 16, ready: true })
    expect(c.items.map((it) => it.key).slice(0, 7)).toEqual(["aas", ...keys])
    expect(c.items.filter((it) => it.where === "dataset").length).toBe(6)
  })

  it("데이터셋 칸이 비면 그 칸이 남은 것으로 세어지고 ready 가 아니다(모델 쪽이 다 차 있어도)", () => {
    const c = registerChecklist(full, { ...dsFull, title: "  ", summary: "", keywords: "" })
    expect(c.missing.map((it) => it.key)).toEqual(["dsTitle", "dsSummary", "dsKeywords"])
    expect(c).toMatchObject({ done: 13, total: 16, ready: false })
  })

  it("개요 · 키워드가 저장 상한을 넘으면 길이 칸이 더해져 ready 가 아니고 datasetStepComplete 도 거짓이다(안 넘으면 칸 수 그대로)", () => {
    expect(registerChecklist(full, { ...dsFull, summary: "짧음" }).total).toBe(16)
    const long = { ...dsFull, summary: "가".repeat(501) }
    expect(registerChecklist(full, long).missing.map((it) => it.key)).toEqual(["dsSummaryLen"])
    expect(datasetStepComplete(long)).toBe(false)
    const many = { ...dsFull, keywords: Array.from({ length: 11 }, (_, i) => `k${i}`).join(", ") }
    expect(registerChecklist(full, many).missing.map((it) => it.key)).toEqual(["dsKeywordsLen"])
    expect(datasetStepComplete(many)).toBe(false)
  })

  it("칸 판정은 datasetStepComplete 와 같다: 한 칸씩 비우면 모두 ready 가 아니고, 다 차면 ready", () => {
    expect(registerChecklist(full, dsFull).ready).toBe(datasetStepComplete(dsFull))
    for (const k of ["title", "detailType", "task", "visibility", "summary", "keywords"] as const) {
      const d = { ...dsFull, [k]: "" }
      expect(registerChecklist(full, d).ready, k).toBe(datasetStepComplete(d))
      expect(registerChecklist(full, d).ready, k).toBe(false)
    }
  })

  it("데이터셋을 주지 않으면 지금까지와 같다(열 칸, ready = registerGate)", () => {
    expect(registerChecklist(full)).toMatchObject({ done: 10, total: 10 })
  })
})
