import { describe, expect, it } from "vitest"

import { parseAasTree } from "./parse-aas-tree"
import { searchTree } from "./tree-search"

const tree = parseAasTree({
  assetAdministrationShells: [{ idShort: "Shell", id: "urn:s", submodels: [{ type: "ModelReference", keys: [{ type: "Submodel", value: "urn:m" }] }] }],
  submodels: [
    {
      modelType: "Submodel",
      id: "urn:m",
      idShort: "Nameplate",
      submodelElements: [
        { modelType: "Property", idShort: "Framework", value: "PyTorch" },
        { modelType: "MultiLanguageProperty", idShort: "Title", value: [{ language: "ko", text: "기판 검사" }] },
      ],
    },
  ],
})
const [shell] = tree.children!
const [plate] = shell.children!
const [framework, title] = plate.children!

describe("AAS 트리 안 찾기", () => {
  it("idShort · 값(여러 언어 값 포함)으로 찾고 위 가지를 펼친다", () => {
    const byName = searchTree(tree, "framew")!
    expect([...byName.matched]).toEqual([framework.id])
    expect(byName.open).toEqual(new Set([tree.id, shell.id, plate.id]))
    expect([...searchTree(tree, "pytorch")!.matched]).toEqual([framework.id])
    expect([...searchTree(tree, "기판")!.matched]).toEqual([title.id])
  })

  it("빈 글은 찾지 않고, 없는 글은 0 곳", () => {
    expect(searchTree(tree, "  ")).toBeNull()
    expect(searchTree(tree, "없는글")!.matched.size).toBe(0)
  })
})
