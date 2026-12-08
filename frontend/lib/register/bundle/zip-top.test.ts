// 이미 만든 zip 의 맨 위 자리 · 빠진 필수 파일 점검(엔진 prep/bundle/rules.py 의 맨 위 자리와 같은 규칙).
import { describe, expect, it } from "vitest"

import { storeZip } from "@/lib/register/bundle/store-zip"
import { NO_ANSWER_IN_ZIP, NOT_A_ZIP, zipReport } from "@/lib/register/bundle/zip-top"

const zip = (...names: string[]) => storeZip(names.map((name) => ({ name, data: new Blob(["x"]) })))
const GOOD = ["entry.py", "model/m.cbm", "reference/input.json", "reference/output.json"]
const ALLOWED = "맨 위에 둘 수 있는 것은 entry.py · requirements.txt · meta.json · model/ · code/ · reference/ 입니다"

describe("zip 맨 위 자리", () => {
  it("꼴이 맞으면 까닭이 없다(맥이 붙인 것은 버린다)", async () => {
    const r = await zipReport(await zip(...GOOD, "meta.json", "code/a.py", "__MACOSX/x", "model/.DS_Store"), true)
    expect(r.gap).toBeNull()
    expect(r.lines.some((l) => l.bad)).toBe(false)
  })

  it("폴더 하나로 싼 zip 은 그 폴더 이름을 대며 막고, 없는 필수 파일도 붉게 보인다", async () => {
    const r = await zipReport(await zip(...GOOD.map((n) => `mybundle/${n}`)), true)
    expect(r.gap).toBe(`${ALLOWED} — mybundle/ 은 둘 수 없습니다`)
    expect(r.lines.filter((l) => l.bad).map((l) => l.text.trim())).toContain("entry.py — 없습니다")
  })

  it("맨 위의 다른 파일도 막는다", async () => {
    expect((await zipReport(await zip(...GOOD, "README.md"), true)).gap).toBe(`${ALLOWED} — README.md 은 둘 수 없습니다`)
  })

  it("entry.py · model/ · 기준 파일이 없으면 무엇이 없는지 말한다", async () => {
    expect((await zipReport(await zip("model/m.cbm"), true)).gap).toBe("묶음에 entry.py · reference/input.json 이(가) 없습니다")
    expect((await zipReport(await zip("entry.py"), false)).gap).toBe("묶음에 model/ 아래 모델 파일 이(가) 없습니다")
  })

  it("기준 답이 없는 zip 은 막지 않고 맞대지 않는다고 알린다", async () => {
    const report = await zipReport(await zip("entry.py", "model/a.cbm", "reference/input.json"), true)
    expect(report.gap).toBeNull()
    expect(report.lines).toContainEqual({ text: NO_ANSWER_IN_ZIP, bad: false })
  })

  it("표 모델이 아니면 기준 파일은 따지지 않는다", async () => {
    expect((await zipReport(await zip("entry.py", "model/a.onnx"), false)).gap).toBeNull()
  })

  it("zip 이 아니면", async () => {
    expect((await zipReport(new Blob(["PK-zip-bytes"]), true)).gap).toBe(NOT_A_ZIP)
  })
})
