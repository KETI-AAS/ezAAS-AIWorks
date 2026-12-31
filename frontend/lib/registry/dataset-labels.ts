import type { Dataset } from "@/lib/registry-data"

/**
 * 데이터셋의 전체 라벨(열) 이름. 정형 데이터는 입력 열 + 목표 변수를 모두 센다(입력 5개 + 출력 1개 = 6개).
 * 열 정보가 없으면(이미지 분류 등) 클래스 이름을 쓴다. 모델 상세 · 데이터셋 상세가 같은 규칙을 쓴다.
 */
export function datasetLabelNames(dataset: Pick<Dataset, "featureColumns" | "target" | "distribution">, classes: string[] = []): string[] {
  const columns = [...(dataset.featureColumns ?? []), ...(dataset.target ? [dataset.target] : [])]
  if (columns.length) return [...new Set(columns)]
  return classes.length ? classes : dataset.distribution.map((c) => c.label)
}
