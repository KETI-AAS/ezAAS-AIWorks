// 압축 없는(STORE) zip 을 브라우저에서 짓는다(카드 0226). React 없음.
// 파일 내용(Blob)은 복사하지 않고 [머리 · 파일 · 꼬리] 로 잇는다. CRC32 를 세려고 파일을 한 번 흘려 읽는다 — 메모리에 드는 것은 덩어리 하나다.
// 이름 순서 · 시각(1980-01-01)을 고정해 같은 입력이면 늘 같은 바이트(같은 지문)가 나온다. 4 GB(zip64)는 다루지 않는다 — 등록 상한(500 MB)보다 크다.

export type ZipEntry = { name: string; data: Blob }

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

export function crc32Update(crc: number, bytes: Uint8Array): number {
  let c = (crc ^ 0xffffffff) >>> 0
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

async function crc32OfBlob(blob: Blob): Promise<number> {
  const reader = blob.stream().getReader()
  let crc = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return crc
    crc = crc32Update(crc, value)
  }
}

const VERSION = 20
const DOS_DATE = 0x0021 // 1980-01-01, 시각 00:00

function record(size: number, fill: (view: DataView) => void): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(size)
  fill(new DataView(bytes.buffer))
  return bytes
}

/** 지역 머리글 · 중앙 목록이 같이 쓰는 칸(offset 부터 26 바이트): 판 · 깃발 · 압축 방식 · 시각 · 날짜 · CRC · 크기 둘 · 이름 길이 · 덧붙임 길이. */
function common(view: DataView, at: number, crc: number, size: number, nameLength: number) {
  view.setUint16(at, VERSION, true)
  view.setUint16(at + 2, 0x0800, true) // 이름은 UTF-8
  view.setUint16(at + 4, 0, true) // STORE
  view.setUint16(at + 6, 0, true)
  view.setUint16(at + 8, DOS_DATE, true)
  view.setUint32(at + 10, crc, true)
  view.setUint32(at + 14, size, true)
  view.setUint32(at + 18, size, true)
  view.setUint16(at + 22, nameLength, true)
  view.setUint16(at + 24, 0, true)
}

export async function storeZip(entries: readonly ZipEntry[]): Promise<Blob> {
  const sorted = [...entries].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  const parts: BlobPart[] = []
  const central: Uint8Array<ArrayBuffer>[] = []
  let offset = 0
  for (const entry of sorted) {
    const name = new Uint8Array(new TextEncoder().encode(entry.name))
    const size = entry.data.size
    const crc = await crc32OfBlob(entry.data)
    const local = record(30, (v) => {
      v.setUint32(0, 0x04034b50, true)
      common(v, 4, crc, size, name.length)
    })
    central.push(
      record(46, (v) => {
        v.setUint32(0, 0x02014b50, true)
        v.setUint16(4, VERSION, true)
        common(v, 6, crc, size, name.length)
        v.setUint32(42, offset, true)
      }),
      name,
    )
    parts.push(local, name, entry.data)
    offset += local.length + name.length + size
    if (offset >= 0xffffffff) throw new Error("묶음이 4 GB 를 넘습니다")
  }
  const centralSize = central.reduce((n, c) => n + c.length, 0)
  const end = record(22, (v) => {
    v.setUint32(0, 0x06054b50, true)
    v.setUint16(8, sorted.length, true)
    v.setUint16(10, sorted.length, true)
    v.setUint32(12, centralSize, true)
    v.setUint32(16, offset, true)
  })
  return new Blob([...parts, ...central, end], { type: "application/zip" })
}
