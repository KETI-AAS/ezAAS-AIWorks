import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"

import type { TreeNode } from "@/lib/aas/aas-types"
import { nodeTypeText } from "@/lib/aas/parse-aas-tree"

import { AasPropertyPanel } from "./aas-property-panel"

// 속성 판의 일반 낱말은 한글이고 규격 낱말(Property · idShort · semanticId …)은 그대로다. 등록 트리 · 「AAS 구조 보기」 창이 같은 부품을 쓴다.
it("속성 판의 소제목 · 하위 요소 종류에 영어 일반 낱말이 없다", () => {
  const node: TreeNode = {
    id: "root", label: "AAS 환경", type: "Environment",
    children: [{ id: "g", label: "ConceptDescriptions", type: "Group" }],
  }
  const html = renderToStaticMarkup(createElement(AasPropertyPanel, { node }))
  for (const word of ["설명", "하위 요소", "묶음", "Property", "idShort", "semanticId"]) expect(html).toContain(word)
  for (const word of ["Description<", "Child Elements", ">Group<"]) expect(html).not.toContain(word)
  expect(nodeTypeText("Group")).toBe("묶음")
  expect(nodeTypeText("Submodel")).toBe("Submodel")
})
