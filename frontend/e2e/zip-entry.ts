// 끝 시험의 기댓값을 화면 · 등록 서비스를 거치지 않고 시험 묶음 zip 에서 바로 읽는다(끝 목록 → 지역 머리글 → 저장 · deflate).
// 시험 묶음 같은 작은 zip 만 다룬다. zip64 · 암호 · 그 밖의 압축은 실패한다.
import { readFileSync } from "node:fs"
import { inflateRawSync } from "node:zlib"

const EOCD = Buffer.from([0x50, 0x4b, 0x05, 0x06])
const CENTRAL = 0x02014b50

export function readZipEntry(zipPath: string, name: string): Buffer {
  const buf = readFileSync(zipPath)
  const eocd = buf.lastIndexOf(EOCD)
  if (eocd < 0) throw new Error(`${zipPath}: zip 끝 머리글이 없다`)
  const count = buf.readUInt16LE(eocd + 10)
  let p = buf.readUInt32LE(eocd + 16)
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== CENTRAL) throw new Error(`${zipPath}: 중앙 목록 꼴이 틀리다`)
    const method = buf.readUInt16LE(p + 10)
    const size = buf.readUInt32LE(p + 20)
    const nameLen = buf.readUInt16LE(p + 28)
    const extraLen = buf.readUInt16LE(p + 30)
    const commentLen = buf.readUInt16LE(p + 32)
    const local = buf.readUInt32LE(p + 42)
    if (buf.toString("utf8", p + 46, p + 46 + nameLen) === name) {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28)
      const data = buf.subarray(start, start + size)
      if (method === 0) return Buffer.from(data)
      if (method === 8) return inflateRawSync(data)
      throw new Error(`${zipPath}: ${name} 의 압축 방식 ${method} 은 읽지 않는다`)
    }
    p += 46 + nameLen + extraLen + commentLen
  }
  throw new Error(`${zipPath}: ${name} 이 없다`)
}

export function readZipJson(zipPath: string, name: string): unknown {
  return JSON.parse(readZipEntry(zipPath, name).toString("utf8")) as unknown
}
