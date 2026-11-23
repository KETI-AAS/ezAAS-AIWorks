// AASX 올리기(서버)가 돌려준 미리 보기 → 옛 등록 화면의 「추출」 함수(extractDatasetMeta · extractModelMeta · analyzeAas)가 읽는 모양.
// 옛 화면은 브라우저에서 읽은 AAS 구조로 추출 칸을 채웠다. 진짜 AASX 는 서버가 읽고 요약만 돌려주므로, 그 요약 값만 같은 칸에 옮긴다.
// 값을 지어내지 않는다: 미리 보기에 있는 값만 옮기고, 없는 값은 칸을 만들지 않는다(화면은 「—」). 모델 판 이름만은 옛 화면이
// 값이 없을 때 「v1.0」 을 대신 보이므로(지어낸 값) 「—」 를 명시해 둔다. 이 구조는 화면에 AAS 구조로 그려지지 않는다.
import type { AasEnvironment, Submodel, SubmodelElement } from "@/lib/aas/aas-types"
import { analyzeAas, type AasAnalysis } from "@/lib/aas/extract-metadata"
import type { AasxUploaded } from "@/lib/register/client"

const prop = (idShort: string, value: string): SubmodelElement => ({
  idShort,
  modelType: "Property",
  valueType: "xs:string",
  value,
})

export function previewToEnvironment(p: AasxUploaded): AasEnvironment {
  const datasetElements: SubmodelElement[] = [prop("DatasetName", p.dataset.name), prop("Version", p.dataset.version)]
  if (p.dataset.problem) datasetElements.push(prop("ProblemType", p.dataset.problem))

  const dataset: Submodel = { id: `${p.shell_id}#AIDataset`, idShort: "AIDataset", submodelElements: datasetElements }
  const model: Submodel = {
    id: `${p.shell_id}#AIModelNameplate`,
    idShort: "AIModelNameplate",
    submodelElements: [prop("Version", p.version_label ?? "—")],
  }
  return { submodels: [dataset, model] }
}

export function previewToAnalysis(p: AasxUploaded): AasAnalysis {
  return analyzeAas(previewToEnvironment(p))
}
