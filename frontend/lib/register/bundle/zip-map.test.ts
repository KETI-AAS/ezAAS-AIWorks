// 올린 zip 의 역할 정하기 · 표준 이름으로 다시 묶기(카드 0237 4-2). 맨 위 자리 규칙은 엔진 prep/bundle/rules.py 와 같다.
import { deflateRawSync, inflateRawSync } from "node:zlib"
import { describe, expect, it } from "vitest"

import { storeZip, writeZip } from "@/lib/register/bundle/store-zip"
import { collisionGap, ENCRYPTED, missingGap, NO_ANSWER_IN_ZIP, NOT_A_ZIP, repackZip, seenZip, unsentNote, unwrapNote, type Role } from "@/lib/register/bundle/zip-map"
import { itemData, offendingTop, readZip } from "@/lib/register/bundle/zip-top"

const zip = (...names: string[]) => storeZip(names.map((name) => ({ name, data: new Blob([name]) })))
const seen = async (blob: Blob, picks: Record<string, Role> = {}, needReference = true) => seenZip(await readZip(blob), picks, needReference)
const GOOD = ["entry.py", "model/m.cbm", "reference/input.json", "reference/output.json"]
const rowOf = (s: Awaited<ReturnType<typeof seen>>, path: string) => s.rows.find((r) => r.path === path)!

/** 다시 묶은 zip 의 이름 → 푼 글. */
async function contents(blob: Blob): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  for (const item of (await readZip(blob))!) {
    const bytes = Buffer.from(await (await itemData(blob, item)).arrayBuffer())
    out[item.name] = (item.method === 8 ? inflateRawSync(bytes) : bytes).toString()
  }
  return out
}

describe("zip 의 파일 역할", () => {
  it("표준 이름이면 체크하고 바꿀 것이 없다(맥이 붙인 것은 버린다)", async () => {
    const s = await seen(await zip(...GOOD, "requirements.txt", "meta.json", "code/a.py", "__MACOSX/x", "model/.DS_Store"))
    expect(s.gap).toBeNull()
    expect(s.changed).toBe(false)
    expect(s.rows.filter((r) => r.standard).map((r) => [r.path, r.role])).toEqual([
      ["entry.py", "entry"],
      ["model/m.cbm", "model"],
      ["reference/input.json", "refInput"],
      ["reference/output.json", "refAnswer"],
      ["requirements.txt", "requirements"],
    ])
    expect(rowOf(s, "meta.json")).toMatchObject({ role: "none", to: "meta.json" })
  })

  it("이름이 다르면 짐작하지 않고 빠진 필수 역할을 말한다", async () => {
    const s = await seen(await zip("predict.py", "weights.cbm"))
    expect(s.gap).toBe(missingGap(["실행 코드(entry.py)", "모델 파일(model/)", "기준 입력(reference/input.json)"]))
    expect(s.rows.map((r) => [r.role, r.to])).toEqual([["none", null], ["none", null]])
    expect(rowOf(s, "predict.py").choices).toEqual(["entry", "model", "none"])
    expect((await seen(await zip("entry.py", "model/a.onnx"), {}, false)).gap).toBeNull() // 표 모델이 아니면 기준 파일은 따지지 않는다
  })

  it("폴더 하나로 싼 zip 은 한 겹 벗겨 알아본다", async () => {
    const s = await seen(await zip(...GOOD.map((n) => `mybundle/${n}`)))
    expect(s.gap).toBeNull()
    expect(s.changed).toBe(true)
    expect(s.notes).toContain(unwrapNote("mybundle/"))
    expect(rowOf(s, "mybundle/entry.py")).toMatchObject({ standard: true, to: "entry.py" })
  })

  it("고른 역할대로 표준 이름이 되고, 자리를 내준 표준 파일 · 맨 위의 모르는 파일은 보내지 않는다", async () => {
    const s = await seen(await zip(...GOOD, "run.py", "README.md"), { "run.py": "entry" })
    expect(s.gap).toBeNull()
    expect(rowOf(s, "run.py")).toMatchObject({ role: "entry", to: "entry.py", standard: false })
    expect(rowOf(s, "entry.py")).toMatchObject({ role: "none", to: null })
    expect(rowOf(s, "README.md").to).toBeNull()
    expect(s.notes).toContain(unsentNote(2))
    // 표준 자리의 파일을 「모름」으로 하면 보내지 않는다(model/ 아래도)
    expect(rowOf(await seen(await zip(...GOOD, "model/old.cbm"), { "model/old.cbm": "none" }), "model/old.cbm").to).toBeNull()
  })

  it("같은 자리에 둘이 담기면 막는다(대소문자만 달라도)", async () => {
    const s = await seen(await zip(...GOOD, "w/M.cbm"), { "w/M.cbm": "model" })
    expect(s.gap).toBe(collisionGap("model/m.cbm", "w/M.cbm", "model/M.cbm"))
    expect(s.rows.filter((r) => r.clash).map((r) => r.path)).toEqual(["model/m.cbm", "w/M.cbm"])
  })

  it("기준 답이 없는 zip 은 막지 않고 맞대지 않는다고 알린다", async () => {
    const s = await seen(await zip("entry.py", "model/a.cbm", "reference/input.json"))
    expect(s.gap).toBeNull()
    expect(s.notes).toContain(NO_ANSWER_IN_ZIP)
  })

  it("zip 이 아니거나 암호가 걸렸으면", async () => {
    expect((await seen(new Blob(["PK-zip-bytes"]))).gap).toBe(NOT_A_ZIP)
    const locked = writeZip(GOOD.map((name) => ({ name, data: new Blob(["x"]), method: 0, crc: 0, size: 1, flags: 1 })))
    expect((await seen(locked)).gap).toBe(ENCRYPTED)
  })
})

describe("다시 묶기", () => {
  it("압축은 풀지 않고 이름만 바꾼다 — 내용이 그대로이고 맨 위 자리 안이다", async () => {
    const body = "def load(d):\n    pass\n".repeat(50)
    const deflated = (name: string, text: string) => ({ name, data: new Blob([new Uint8Array(deflateRawSync(text))]), method: 8, crc: 7, size: Buffer.byteLength(text) })
    const source = writeZip([
      deflated("pkg/predict.py", body),
      deflated("pkg/가중치.cbm", "CBM"),
      deflated("pkg/sample.json", "[1]"),
      deflated("pkg/notes.md", "memo"),
    ])
    const picks: Record<string, Role> = { "pkg/predict.py": "entry", "pkg/가중치.cbm": "model", "pkg/sample.json": "refInput" }
    const items = (await readZip(source))!
    const plan = seenZip(items, picks, true)
    expect(plan.gap).toBeNull()
    const out = await repackZip(new File([source], "mine.zip"), items, plan)
    expect(out.name).toBe("mine.zip")
    expect(await contents(out)).toEqual({ "entry.py": body, "model/가중치.cbm": "CBM", "reference/input.json": "[1]" })
    expect((await readZip(out))!.map((i) => [i.method, i.crc])).toEqual([[8, 7], [8, 7], [8, 7]])
    expect(offendingTop((await readZip(out))!.map((i) => i.name))).toBeNull()
  })
})
