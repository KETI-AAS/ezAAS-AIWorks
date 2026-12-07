// 압축 없는 zip 짓기. 만든 바이트를 시험이 따로(중앙 목록 → 지역 머리글) 읽고 CRC 는 node:zlib 과 맞댄다.
// 못 보는 것: 엔진(CPython zipfile)이 이 zip 을 푸는지 — 실측(카드 0226)이 본다.
import { crc32 } from "node:zlib"
import { describe, expect, it } from "vitest"

import { storeZip, type ZipEntry } from "@/lib/register/bundle/store-zip"

async function read(zip: Blob) {
  const buf = Buffer.from(await zip.arrayBuffer())
  const end = buf.length - 22
  const count = buf.readUInt16LE(end + 10)
  let p = buf.readUInt32LE(end + 16)
  const out: { name: string; method: number; time: number; crc: number; data: Buffer }[] = []
  for (let i = 0; i < count; i++) {
    expect(buf.readUInt32LE(p)).toBe(0x02014b50)
    const nameLength = buf.readUInt16LE(p + 28)
    const local = buf.readUInt32LE(p + 42)
    expect(buf.readUInt32LE(local)).toBe(0x04034b50)
    const size = buf.readUInt32LE(p + 20)
    const start = local + 30 + buf.readUInt16LE(local + 26)
    out.push({
      name: buf.toString("utf8", p + 46, p + 46 + nameLength),
      method: buf.readUInt16LE(p + 10),
      time: buf.readUInt32LE(p + 12),
      crc: buf.readUInt32LE(p + 16),
      data: buf.subarray(start, start + size),
    })
    p += 46 + nameLength
  }
  return out
}

const entry = (name: string, text: string): ZipEntry => ({ name, data: new Blob([text]) })
const sample = [entry("model/model.cbm", "바이트"), entry("entry.py", "def load(d): pass\n"), entry("reference/input.json", "[]")]

describe("storeZip", () => {
  it("이름 · 바이트 · CRC 가 준 것 그대로이고 압축하지 않는다", async () => {
    const files = await read(await storeZip(sample))
    expect(files.map((f) => [f.name, f.data.toString("utf8"), f.method])).toEqual([
      ["entry.py", "def load(d): pass\n", 0],
      ["model/model.cbm", "바이트", 0],
      ["reference/input.json", "[]", 0],
    ])
    for (const f of files) expect(f.crc).toBe(crc32(f.data))
  })

  it("넣는 순서가 달라도 같은 바이트다(이름 순 · 시각 고정)", async () => {
    const a = Buffer.from(await (await storeZip(sample)).arrayBuffer())
    const b = Buffer.from(await (await storeZip([...sample].reverse())).arrayBuffer())
    expect(a.equals(b)).toBe(true)
    expect(new Set((await read(await storeZip(sample))).map((f) => f.time))).toEqual(new Set([0x00210000]))
  })

  it("빈 파일 · 여러 덩어리로 읽히는 큰 파일도 CRC 가 맞는다", async () => {
    const big = Buffer.alloc(300_000, 7)
    const files = await read(await storeZip([{ name: "model/big.bin", data: new Blob([big]) }, entry("model/empty", "")]))
    expect(files.map((f) => f.data.length)).toEqual([300_000, 0])
    expect(files[0].crc).toBe(crc32(big))
    expect(files[1].crc).toBe(0)
  })
})
