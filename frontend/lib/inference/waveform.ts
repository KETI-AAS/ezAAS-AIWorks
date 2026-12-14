// 음성 파일에서 파형 높이를 뽑는다. 브라우저의 디코더만 쓰고 새 의존성은 없다.

// 채널 값을 구간별 최대 크기로 줄인다. 0~1.
export function peaksOf(data: Float32Array, buckets: number): number[] {
  if (buckets <= 0 || data.length === 0) return []
  const size = Math.max(1, Math.floor(data.length / buckets))
  const out: number[] = []
  for (let b = 0; b < buckets; b++) {
    let max = 0
    const end = Math.min(data.length, (b + 1) * size)
    for (let i = b * size; i < end; i++) max = Math.max(max, Math.abs(data[i]))
    out.push(Math.min(1, max))
  }
  return out
}

// 너무 큰 파일은 디코딩하다 탭이 멈출 수 있어 그리지 않는다.
export const MAX_DECODE_BYTES = 80_000_000

export async function decodePeaks(file: File, buckets: number): Promise<number[] | null> {
  if (file.size > MAX_DECODE_BYTES) return null
  const Ctx: typeof AudioContext | undefined =
    typeof AudioContext !== "undefined"
      ? AudioContext
      : (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) return null
  let ctx: AudioContext | null = null
  try {
    ctx = new Ctx()
    const buf = await ctx.decodeAudioData(await file.arrayBuffer())
    return peaksOf(buf.getChannelData(0), buckets)
  } catch {
    return null
  } finally {
    void ctx?.close().catch(() => {})
  }
}
