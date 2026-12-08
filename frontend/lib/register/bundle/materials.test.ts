// 세 칸의 고른 순간 점검 글 · 도구 갈래 · 조립한 묶음의 꼴. 못 보는 것: 화면 칸 아래에 글이 뜨는지는 e2e 가 본다.
import { describe, expect, it } from "vitest"

import { assembleBundle, bundleName } from "@/lib/register/bundle/assemble"
import { judgeMaterials, MISSING_ENTRY, MISSING_MATERIALS, type MaterialsInput } from "@/lib/register/bundle/materials"
import { parseReference } from "@/lib/register/bundle/reference"
import { modelPlan, NO_RUNTIME, ONNX_BLOCKED, toolUnknown, ZIP_IN_MODEL_FIELD } from "@/lib/register/bundle/tools"
import { offendingTop } from "@/lib/register/bundle/zip-top"

const csv = (text: string) => parseReference(text, "a.csv")
const base: MaterialsInput = {
  modelFileName: "pcb.cbm", entry: null, requirements: null, input: csv("a,b\n1,2\n3,\n"), answer: csv("y\n1.5\n2.5\n"), answerPicked: true,
  target: "y", problem: "regression", classValues: [], aasTool: "CatBoost 1.2",
}
const judge = (patch: Partial<MaterialsInput> = {}) => judgeMaterials({ ...base, ...patch })

describe("고른 순간 점검 글", () => {
  it("다 맞으면 재료가 생기고, 입력 열 줄을 보인다", () => {
    const j = judge()
    expect(j.gap).toBeNull()
    expect(j.columnsLine).toBe("이 열 2개가 추론 · 학습의 입력 칸이 됩니다: a, b")
    expect([j.materials?.columns, j.materials?.outputs, j.materials?.classes, j.materials?.tool?.algorithm]).toEqual([["a", "b"], ["y"], null, "catboost"])
  })

  it("기준 답을 안 고르면 답 없는 묶음이 된다 — reference/output.json 을 넣지 않고 출력 이름도 정하지 않는다", async () => {
    const j = judge({ answer: null, answerPicked: false })
    expect([j.gap, j.materials?.answerJson, j.materials?.outputs]).toEqual([null, null, null])
    const text = await (await assembleBundle(new File(["m"], "pcb.cbm"), j.materials!, "# entry")).text()
    expect(text).toContain("reference/input.json")
    expect(text).not.toContain("reference/output.json")
    expect(text).toContain('"outputs":null')
  })

  it("모델 파일 · 기준 입력이 없거나 고른 기준 답을 아직 못 읽었으면 막는다", () => {
    for (const patch of [{ modelFileName: null }, { input: null }, { answer: null }] as Partial<MaterialsInput>[]) {
      expect(judge(patch).gap).toBe(MISSING_MATERIALS)
    }
  })

  it("줄 수가 다르거나 0줄이면", () => {
    expect(judge({ answer: csv("y\n1\n") }).answerGap).toBe("기준 입력은 2줄, 기준 답은 1줄입니다 — 줄 수가 같아야 합니다")
    expect(judge({ input: csv("a\n"), answer: csv("y\n") }).answerGap).toContain("한 줄 이상이어야 합니다")
  })

  it("답에 정답 열이 없으면", () => {
    expect(judge({ answer: csv("z\n1\n2\n") }).answerGap).toBe("기준 답에 타깃 열 〈y〉이 없습니다 — 타깃 열 물음으로")
  })

  it("입력에 글 칸이 있으면(우리 실행 코드는 숫자만) — 직접 준 실행 코드면 막지 않는다", () => {
    const text = csv("a,b\n1,x\n2,y\n")
    expect(judge({ input: text }).inputGap).toBe("글 칸 1개(b) — 이 길은 숫자 칸만 받습니다")
    expect(judge({ input: text, entry: new Blob(["x"]) }).gap).toBeNull()
  })

  it(".cbm · .ubj 는 AAS 도구와 달라도 막지 않고 알린다 — 엔진이 파일 쪽으로 띄운다", () => {
    const j = judge({ aasTool: "scikit-learn 1.7" })
    expect(j.gap).toBeNull()
    expect(j.modelNote).toBe("AAS 의 프레임워크는 scikit-learn 1.7 인데 모델 파일은 CatBoost(.cbm)입니다 — 등록은 됩니다. 등록 뒤 「어긋남」 이 뜨면 모델 상세에서 CatBoost 로 고쳐 저장하세요")
    expect(judge({ aasTool: "CatBoostRegressor" }).modelNote).toContain("등록은 됩니다")
    expect(judge({ aasTool: "" }).modelNote).toBeNull()
    expect(judge({ aasTool: "CatBoost 1.2" }).modelNote).toBeNull()
  })

  it("파일 꼴이 도구를 확실히 말하지 않는 것은 AAS 도구와 다르면 막는다", () => {
    expect(judge({ modelFileName: "m.txt", aasTool: "XGBoost" }).modelGap).toBe("모델 파일은 LightGBM(.txt)인데 AAS 프레임워크는 XGBoost 입니다")
  })

  it("분류 값이 모두 정수 꼴이면 라벨 · 답의 정답 열이 정수다", () => {
    const m = judge({ problem: "classification", classValues: ["0", "1"], answer: csv("y\n1\n0\n") }).materials
    expect([m?.classes, m?.answerJson]).toEqual([[0, 1], '[{"y":1},{"y":0}]'])
    const t = judge({ problem: "classification", classValues: ["O", "P"], answer: csv("y\nP\nO\n") }).materials
    expect([t?.classes, t?.answerJson]).toEqual([["O", "P"], '[{"y":"P"},{"y":"O"}]'])
  })
})

describe("분류 값 알림", () => {
  it("기준 답의 값이 적은 분류 값에 없으면 두 값을 나란히 알리고 막지는 않는다", () => {
    const j = judge({ problem: "classification", classValues: ["O", "P"], answer: csv("y\n1\n0\n") })
    expect(j.classNote).toBe("기준 답의 값은 1 · 0, 적은 라벨은 O · P 입니다 — 다르면 라벨 물음에서 고쳐 주세요")
    expect(j.gap).toBeNull()
    expect(judge({ problem: "classification", classValues: ["0", "1", "2"], answer: csv("y\n1\n0\n") }).classNote).toBeNull()
    expect(judge().classNote).toBeNull()
  })
})

describe("도구 갈래", () => {
  it("아는 도구 넷은 우리가 만들고, ONNX · PyTorch · zip 은 고른 순간 막는다", () => {
    for (const [name, aas] of [["a.cbm", ""], ["a.ubj", ""], ["a.json", "XGBoost"], ["a.txt", "Light GBM"], ["a.joblib", "scikit-learn"], ["a.PKL", "sklearn (joblib)"]]) {
      expect(modelPlan(name, aas, false).kind).toBe("generated")
    }
    expect(modelPlan("a.onnx", "ONNX", false)).toEqual({ kind: "blocked", reason: ONNX_BLOCKED })
    expect(modelPlan("a.pt", "CatBoost", true)).toEqual({ kind: "blocked", reason: NO_RUNTIME })
    expect(modelPlan("a.zip", "", false)).toEqual({ kind: "blocked", reason: ZIP_IN_MODEL_FIELD })
  })

  it("모르는 파일 꼴은 AAS 도구가 넷 중 하나일 때만 실행 코드 길이 열린다", () => {
    expect(modelPlan("a.bin", "LightGBM", false)).toEqual({ kind: "own-code", note: null })
    expect(modelPlan("a.bin", "TensorFlow", false)).toEqual({ kind: "blocked", reason: NO_RUNTIME })
    expect(modelPlan("a.bin", "", true)).toEqual({ kind: "blocked", reason: NO_RUNTIME })
    expect(judge({ modelFileName: "a.bin" }).gap).toBe(MISSING_ENTRY)
  })

  it("파일 꼴이 도구를 말하지 않는데 AAS 도구 칸이 비면 실행 코드를 줘도 막는다", () => {
    for (const name of ["a.json", "a.txt", "a.joblib", "a.pkl"]) {
      expect(modelPlan(name, " ", true)).toEqual({ kind: "blocked", reason: toolUnknown(name.slice(1)) })
    }
    expect(modelPlan("a.pkl", "TensorFlow", true)).toEqual({ kind: "blocked", reason: NO_RUNTIME })
  })

  it("pickle 에 실행 코드를 주면 AAS 도구의 실행 환경에서 돈다", () => {
    expect(modelPlan("a.pkl", "XGBoost", false).kind).toBe("blocked")
    expect(modelPlan("a.pkl", "XGBoost", true)).toEqual({ kind: "own-code", note: null })
  })
})

const names = async (zip: File) => {
  const buf = Buffer.from(await zip.arrayBuffer())
  const out: string[] = []
  for (let p = buf.readUInt32LE(buf.length - 6); buf.readUInt32LE(p) === 0x02014b50; p += 46 + buf.readUInt16LE(p + 28)) {
    out.push(buf.toString("utf8", p + 46, p + 46 + buf.readUInt16LE(p + 28)))
  }
  return { out, text: buf.toString("utf8") }
}

describe("조립한 묶음", () => {
  it("우리 실행 코드: 맨 위 자리 안이고 모델은 model/model.<확장자>, meta.json 이 열 · 정답 열을 적는다", async () => {
    const zip = await assembleBundle(new File(["M"], "PCB 모델.cbm"), judge().materials!, "# entry")
    const { out, text } = await names(zip)
    expect(zip.name).toBe(bundleName("PCB 모델.cbm"))
    expect(out).toEqual(["entry.py", "meta.json", "model/model.cbm", "reference/input.json", "reference/output.json", "requirements.txt"])
    expect(offendingTop(out)).toBeNull()
    expect(text).toContain('"columns":["a","b"],"classes":null,"target":"y","problem_type":"regression","outputs":["y"],"original_file":"PCB 모델.cbm"')
  })

  it("직접 준 실행 코드: 그 코드와 원래 파일 이름을 담고 meta.json 은 만들지 않는다", async () => {
    const m = judge({ modelFileName: "w.bin", entry: new Blob(["MY-ENTRY"]) }).materials!
    const { out, text } = await names(await assembleBundle(new File(["M"], "w.bin"), m, "OURS"))
    expect(out).toEqual(["entry.py", "model/w.bin", "reference/input.json", "reference/output.json"])
    expect(text).toContain("MY-ENTRY")
    expect(text).not.toContain("OURS")
  })
})
