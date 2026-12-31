/**
 * 견본 Hub 항목 하나: 표 모델. AAS 가 AI 명판 · AI 데이터셋 꼴이라, 견본 모드의 등록 2단계에서
 * AAS 에서 읽은 값 · 출처 줄 · 추론 정보를 볼 수 있다. 값은 전부 지어낸 것이다.
 */
import type { SubmodelElement } from "@/lib/aas/aas-types"

import type { HubEnvironment, HubItem } from "./contract"

const HUB_ID = "urn:aas:sample-tabular-molding:v1"

const property = (idShort: string, value: string) => ({ modelType: "Property", idShort, valueType: "xs:string", value })
const group = (idShort: string, value: SubmodelElement[]) => ({ modelType: "SubmodelElementCollection", idShort, value })
const submodel = (idShort: string, submodelElements: SubmodelElement[]) => ({ modelType: "Submodel", id: `${HUB_ID}:${idShort}`, idShort, submodelElements })

const submodels = [
  submodel("AIModelNameplate", [
    group("Inputs", [property("KindOfInput", "tabular")]),
    group("Outputs", [group("Dimension1", [property("Result", "predicted")])]),
    property("ProgramLanguage", "Python 3.11"),
    property("Framework", "CatBoost"),
  ]),
  submodel("AIDataset", [
    group("Metadata", [property("TargetVariable", "target"), property("Filetype", "csv")]),
    group("Labeled", [group("Regression", [property("Kind", "continuous")])]),
  ]),
]

export function tabularHubRow(instance_key: number): { item: HubItem; detail: HubEnvironment } {
  const environment = {
    assetAdministrationShells: [
      {
        id: HUB_ID,
        idShort: "sample-tabular-molding",
        submodels: submodels.map((sm) => ({ type: "ModelReference", keys: [{ type: "Submodel", value: sm.id }] })),
      },
    ],
    submodels,
  }
  return {
    item: {
      instance_key,
      name: "사출 치수 예측 패키지",
      aas_identifier: HUB_ID,
      aas_id_short: "sample-tabular-molding",
      asset_id: null,
      platform: "sample",
      updated_at: "2026-11-01",
      contains: ["AI ModelNameplate", "AI Dataset"],
      submodel_count: submodels.length,
      status: null,
      deleted: false,
      uploader_login: "sample.user",
    },
    detail: { instance_key, deleted: false, environment },
  }
}
