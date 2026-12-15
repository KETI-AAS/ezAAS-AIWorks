/**
 * 모델 파일 하나를 DeployEngine 이 받는 묶음(zip)으로 감싼다 — 브라우저에서 부른다.
 *
 * DeployEngine 계약(DeployEngine docs/DE-API-계약.md 3-1 묶음 파일): 모델 한 판은 zip 하나로 올리고, 모델 파일은 묶음의 `model/` 에 둔다.
 * 첫 판 형식은 joblib · pkl · ubj · json · txt · cbm · onnx · pt.
 * 이미 .zip 이면 그대로 둔다(사용자가 entry.py · reference/ 까지 묶어 올린 경우).
 *
 * 압축은 하지 않고 담기만 한다(STORE). 외부 라이브러리 없이 zip 형식(APPNOTE)의 필요한 부분만 쓴다.
 */

/** DeployEngine 이 묶음의 model/ 에서 읽는 모델 파일 형식 */
export const DE_MODEL_FILE_EXTENSIONS = [".cbm", ".pkl", ".joblib", ".json", ".ubj", ".txt", ".onnx", ".pt"] as const

export function isZipName(name: string): boolean {
  return name.toLowerCase().endsWith(".zip")
}

export function isDeployEngineModelFile(name: string): boolean {
  const lower = name.toLowerCase()
  return DE_MODEL_FILE_EXTENSIONS.some((ext) => lower.endsWith(ext))
}

/** DeployEngine 이 풀지 않는 이름 글자(윈도에서 못 쓰는 글자 · 경로 구분자 · 제어 글자)를 _ 로 바꾼다. */
function safeEntryName(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/[. ]+$/, "")
  return cleaned || "model"
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(data: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

type Entry = { name: string; data: Uint8Array }

/** 항목들을 압축 없이 담은 zip 바이트. 시각은 1980-01-01 로 고정(같은 파일이면 같은 바이트 → 같은 해시). */
export function zipStore(entries: Entry[]): Uint8Array {
  const enc = new TextEncoder()
  const DOS_TIME = 0
  const DOS_DATE = (0 << 9) | (1 << 5) | 1 // 1980-01-01
  const UTF8_FLAG = 0x0800
  const locals: Uint8Array[] = []
  const centrals: Uint8Array[] = []
  let offset = 0

  for (const e of entries) {
    const name = enc.encode(e.name)
    const crc = crc32(e.data)
    const size = e.data.length

    const local = new Uint8Array(30 + name.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(4, 20, true)
    lv.setUint16(6, UTF8_FLAG, true)
    lv.setUint16(8, 0, true) // STORE
    lv.setUint16(10, DOS_TIME, true)
    lv.setUint16(12, DOS_DATE, true)
    lv.setUint32(14, crc, true)
    lv.setUint32(18, size, true)
    lv.setUint32(22, size, true)
    lv.setUint16(26, name.length, true)
    lv.setUint16(28, 0, true)
    local.set(name, 30)

    const central = new Uint8Array(46 + name.length)
    const cv = new DataView(central.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(8, UTF8_FLAG, true)
    cv.setUint16(10, 0, true)
    cv.setUint16(12, DOS_TIME, true)
    cv.setUint16(14, DOS_DATE, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, size, true)
    cv.setUint32(24, size, true)
    cv.setUint16(28, name.length, true)
    cv.setUint32(42, offset, true)
    central.set(name, 46)

    locals.push(local, e.data)
    centrals.push(central)
    offset += local.length + size
  }

  const centralSize = centrals.reduce((n, c) => n + c.length, 0)
  const end = new Uint8Array(22)
  const ev = new DataView(end.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(8, entries.length, true)
  ev.setUint16(10, entries.length, true)
  ev.setUint32(12, centralSize, true)
  ev.setUint32(16, offset, true)

  const parts = [...locals, ...centrals, end]
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

/** 모델 파일을 DeployEngine 묶음으로: .zip 이면 그대로, 아니면 `model/<파일 이름>` 하나를 담은 `<이름>.zip`. */
export async function toModelBundle(file: File): Promise<File> {
  if (isZipName(file.name)) return file
  const name = safeEntryName(file.name)
  const bytes = zipStore([{ name: `model/${name}`, data: new Uint8Array(await file.arrayBuffer()) }])
  const stem = name.replace(/\.[^.]+$/, "") || "model"
  return new File([bytes], `${stem}.zip`, { type: "application/zip" })
}
