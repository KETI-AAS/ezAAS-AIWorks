import { describe, expect, it } from "vitest"

import { analyzeAas, extractDatasetMeta } from "@/lib/aas/extract-metadata"
import { parseAasTree } from "@/lib/aas/parse-aas-tree"
import type { AasxUploaded } from "@/lib/register/client"

import { structureOf, structureOmitted } from "./aasx-structure"

const base: AasxUploaded = {
  aasx_sha256: "ab".repeat(32),
  size_bytes: 10,
  file_name: "a.aasx",
  shell_id: "urn:s:1",
  version_label: "1.0",
  aas_version: "3.0",
  product_uri: "urn:p:1",
  skipped: [],
  dataset: { name: "d", version: "1.0", problem: null, product_aas_identifier: null, notes: [] },
}

// 서버가 주는 꼴(aas-core JSON): 셸이 서브모델을 참조로 가리킨다.
const environment = {
  assetAdministrationShells: [
    {
      modelType: "AssetAdministrationShell",
      id: "urn:s:1",
      idShort: "Shell",
      assetInformation: { assetKind: "Instance" },
      submodels: [{ type: "ModelReference", keys: [{ type: "Submodel", value: "urn:sm:ds" }] }],
    },
  ],
  submodels: [
    {
      modelType: "Submodel",
      id: "urn:sm:ds",
      idShort: "AIDataset",
      submodelElements: [
        { modelType: "Property", idShort: "DatasetName", valueType: "xs:string", value: "motor-set" },
        { modelType: "Property", idShort: "Version", valueType: "xs:string", value: "2.0" },
      ],
    },
  ],
  conceptDescriptions: [],
}

describe("structureOf", () => {
  it("서버가 준 구조를 그대로 돌려주고 옛 트리 · 추출이 읽는다", () => {
    const env = structureOf({ ...base, environment } as AasxUploaded)
    expect(env).toBe(environment)
    const tree = parseAasTree(env!)
    expect(tree.children?.[0].children?.map((n) => n.label)).toEqual(["AIDataset"])
    expect(tree.children?.[0].children?.[0].children?.[0].value).toBe("motor-set")
    const dataset = analyzeAas(env!).submodels.find((s) => s.autoKind === "dataset")
    expect(dataset).toBeDefined()
    expect(extractDatasetMeta(dataset!.submodel)).toMatchObject({ title: "AIDataset", version: "2.0" })
  })

  it("구조가 없거나 꼴이 틀리면 null 이다(가짜 구조를 만들지 않는다)", () => {
    expect(structureOf(base)).toBeNull()
    expect(structureOf({ ...base, environment: null } as unknown as AasxUploaded)).toBeNull()
    expect(structureOf({ ...base, environment: { submodels: [] } } as unknown as AasxUploaded)).toBeNull()
    expect(structureOf({ ...base, environment: "x" } as unknown as AasxUploaded)).toBeNull()
  })

  it("싣지 않은 까닭 낱말은 too_large 일 때만 참이다", () => {
    expect(structureOmitted({ ...base, environment: null, environment_omitted: "too_large" } as unknown as AasxUploaded)).toBe(true)
    expect(structureOmitted(base)).toBe(false)
    expect(structureOmitted({ ...base, environment_omitted: "other" } as unknown as AasxUploaded)).toBe(false)
  })
})
