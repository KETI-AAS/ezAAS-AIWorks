import { deflateRawSync } from "node:zlib"
import { describe, expect, it } from "vitest"
import { parseZipMeta, readZipMeta, zipMetaGaps, type AnsweredInference } from "@/lib/register/bundle/zip-meta"

/** 항목 몇 개짜리 zip(저장 0 · deflate 8). crc 는 읽지 않으므로 0. */
function zipOf(files: { name: string; text: string; deflate?: boolean }[]): Blob {
  const locals: Buffer[] = []
  const centrals: Buffer[] = []
  let offset = 0
  for (const f of files) {
    const name = Buffer.from(f.name)
    const raw = Buffer.from(f.text)
    const data = f.deflate ? deflateRawSync(raw) : raw
    const method = f.deflate ? 8 : 0
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(method, 8)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(raw.length, 22)
    local.writeUInt16LE(name.length, 26)
    locals.push(local, name, data)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(method, 10)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(raw.length, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt32LE(offset, 42)
    centrals.push(central, name)
    offset += 30 + name.length + data.length
  }
  const cd = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(cd.length, 12)
  end.writeUInt32LE(offset, 16)
  return new Blob([Buffer.concat([...locals, cd, end])])
}

const META = JSON.stringify({ algorithm: "catboost", target: "yield", problem_type: "regression", outputs: ["yield"], classes: null })

describe("zip 묶음 meta.json 맞대기(0256 감사 5)", () => {
  it("맨 위 meta.json 을 저장 · deflate 둘 다 읽고, 없거나 안쪽 자리면 null", async () => {
    expect(await readZipMeta(zipOf([{ name: "entry.py", text: "x" }, { name: "meta.json", text: META }]))).toBe(META)
    expect(await readZipMeta(zipOf([{ name: "meta.json", text: META, deflate: true }, { name: "model/m.cbm", text: "b" }]))).toBe(META)
    expect(await readZipMeta(zipOf([{ name: "code/meta.json", text: META }]))).toBeNull()
    expect(await readZipMeta(new Blob(["not a zip"]))).toBeNull()
    // 폴더 한 겹으로 싼 zip 은 벗겨서 보내므로 그 meta.json 을 맞댄다(0237 4-2)
    expect(await readZipMeta(zipOf([{ name: "pkg/entry.py", text: "x" }, { name: "pkg/meta.json", text: META }]))).toBe(META)
  })

  it("엔진 낱말을 분류 · 회귀로 읽고, 꼴이 틀리면 그 칸은 없음", () => {
    expect(parseZipMeta(META)).toEqual({ problem: "regression", target: "yield", outputs: ["yield"], classes: null })
    expect(parseZipMeta(JSON.stringify({ problem_type: "binary_classification", classes: [0, 1] }))).toEqual({ problem: "classification", target: null, outputs: null, classes: ["0", "1"] })
    expect(parseZipMeta(JSON.stringify({ problem_type: "clustering", target: 3 }))).toEqual({ problem: null, target: null, outputs: null, classes: null })
    expect(parseZipMeta("{")).toBeNull()
    expect(parseZipMeta("[]")).toBeNull()
  })

  it("meta 가 말한 칸 중 앞 답과 다른 것만(출력 · 라벨은 순서 무관 · 라벨은 분류일 때만)", () => {
    const a: AnsweredInference = { outputTarget: "yield", outputNames: ["yield"], problem: "regression", classValues: [] }
    expect(zipMetaGaps(parseZipMeta(META)!, a)).toEqual([])
    expect(zipMetaGaps(parseZipMeta(META)!, { ...a, problem: "classification", outputTarget: "y" }).map((g) => g.field)).toEqual(["problem", "target"])
    const cls = parseZipMeta(JSON.stringify({ problem_type: "multiclass_classification", target: "t", outputs: ["t", "p"], classes: ["a", "b", "c"] }))!
    const answered: AnsweredInference = { outputTarget: "t", outputNames: ["p", "t"], problem: "classification", classValues: ["c", "b", "a"] }
    expect(zipMetaGaps(cls, answered)).toEqual([])
    expect(zipMetaGaps(cls, { ...answered, classValues: ["a", "b"] })).toEqual([{ field: "classes", meta: "a · b · c", answered: "a · b" }])
  })
})
