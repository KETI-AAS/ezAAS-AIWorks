import { expect, test } from "vitest"

import type { TreeNode } from "@/lib/aas/aas-types"
import { parseAasTree } from "@/lib/aas/parse-aas-tree"

// 저장된 AAS 를 보기 트리로(0251): 여러 말 값 · 참조 · 범위의 값과 설명의 언어를 버리지 않는다.
const ml = (...pairs: [string, string][]) => pairs.map(([language, text]) => ({ language, text }))

function nodes(elements: Record<string, unknown>[]): Record<string, TreeNode> {
  const tree = parseAasTree({
    assetAdministrationShells: [{ idShort: "shell", id: "urn:s", submodels: [{ type: "ModelReference", keys: [{ type: "Submodel", value: "urn:sm" }] }] }],
    submodels: [{ modelType: "Submodel", idShort: "sm", id: "urn:sm", submodelElements: elements }],
  })
  return Object.fromEntries((tree.children![0].children![0].children ?? []).map((n) => [n.idShort!, n]))
}

test("여러 말 값은 ko → en → 첫 값이고 고른 언어를 꼬리표로 단다", () => {
  const mlp = (idShort: string, value: unknown) => ({ modelType: "MultiLanguageProperty", idShort, value })
  const n = nodes([
    mlp("both", ml(["en", "Name"], ["ko", "이름"])),
    mlp("english", ml(["de", "Abteilung"], ["en", "Dept"])),
    mlp("other", ml(["en", " "], ["de", "Firma"])),
    mlp("empty", []),
  ])
  expect([n.both.value, n.both.badge]).toEqual(["이름", "ko"])
  expect([n.english.value, n.english.badge]).toEqual(["Dept", "en"])
  expect([n.other.value, n.other.badge]).toEqual(["Firma", "de"])
  expect([n.empty.value, n.empty.badge]).toEqual([undefined, undefined])
})

test("참조는 열쇠 값, 범위는 최소 ~ 최대이고 설명은 그 설명의 언어를 함께 싣는다", () => {
  const n = nodes([
    { modelType: "ReferenceElement", idShort: "ref", value: { type: "ModelReference", keys: [{ type: "Submodel", value: "urn:a" }, { type: "Property", value: "b" }] } },
    { modelType: "Range", idShort: "range", valueType: "xs:double", min: "0", max: "10" },
    { modelType: "Range", idShort: "open", valueType: "xs:double", max: "10" },
    { modelType: "Property", idShort: "plain", value: "7", description: ml(["de", "Wert"]) },
  ])
  expect(n.ref.value).toBe("urn:a / b")
  expect([n.range.value, n.range.badge]).toEqual(["0 ~ 10", "xs:double"])
  expect(n.open.value).toBe("~ 10")
  expect([n.plain.value, n.plain.description, n.plain.language]).toEqual(["7", "Wert", "de"])
})

test("「id」 는 규격의 id 만이고 이름 없는 요소의 라벨은 semanticId 를 쓴다 · assetInformation 은 shell 아래에 보인다", () => {
  const semanticId = { type: "ExternalReference", keys: [{ type: "GlobalReference", value: "urn:example:meaning" }] }
  const tree = parseAasTree({
    assetAdministrationShells: [{ id: "urn:example:aas", idShort: "Shell", assetInformation: { assetKind: "Instance", globalAssetId: "urn:example:asset" }, submodels: [{ type: "ModelReference", keys: [{ type: "Submodel", value: "urn:example:sm" }] }] }],
    submodels: [{ modelType: "Submodel", id: "urn:example:sm", idShort: "Sm", submodelElements: [{ modelType: "SubmodelElementList", idShort: "List", semanticId, value: [{ modelType: "Property", semanticId, value: "x" }] }] }],
  } as never)
  const shell = JSON.stringify(tree)
  expect(shell).toContain('"label":"assetInformation"')
  expect(shell).toContain('"value":"urn:example:asset"')
  const find = (node: TreeNode, label: string): TreeNode | undefined =>
    node.label === label ? node : (node.children ?? []).map((n) => find(n, label)).find(Boolean)
  expect(find(tree, "List")?.externalId).toBeUndefined()
  expect(find(tree, "urn:example:meaning")?.externalId).toBeUndefined()
  expect(find(tree, "Sm")?.externalId).toBe("urn:example:sm")
})
