// 서버 전용. 실제 어댑터 모듈이 같이 쓰는 작은 도구. 값을 지어내지 않는다.
import type { Loaded, MetricValue, ShownPair, AssetPair } from "@/lib/data-source/contract"
import { NO_METRIC } from "@/lib/registry/catalog-adapter"

export const ok = <T>(data: T): Loaded<T> => ({ state: "ok", data })
export const unavailable = <T>(): Loaded<T> => ({ state: "unavailable" })

/**
 * 짝 줄 → 화면 짝. 내려받기 수 · 별점은 뒷단에 없어 null.
 * 대표 지표는 모델 지표에서 읽힌 값이면 그대로 두고, develop 이 지표가 없을 때 넣는 「수치 없음」 만 null 로 바꾼다.
 */
export function shownPair(p: AssetPair): ShownPair {
  return { ...p, metric: p.metric.value === NO_METRIC ? null : p.metric, downloads: null, stars: null }
}

/** 지표 사전 → 화면 줄. 값은 서비스가 준 숫자 그대로 글로 바꾼다. 비면 null. */
export function performanceOf(metrics: Record<string, number> | undefined): MetricValue[] | null {
  const rows = Object.entries(metrics ?? {}).map(([label, value]) => ({ label, value: String(value) }))
  return rows.length > 0 ? rows : null
}
