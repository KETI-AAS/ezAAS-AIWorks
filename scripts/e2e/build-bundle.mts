// front 의 등록 묶음 짜기를 그대로 부른다(lib/register/v1-bundle.ts 와 같은 순서) — 실행 코드 본만 파일로 받는다.
import { readFileSync, writeFileSync } from "node:fs"
import { autoTable, readDatasetHead, tableRead } from "@/lib/register/bundle/auto-input"
import { assembleBundle } from "@/lib/register/bundle/assemble"
import { judgeMaterials } from "@/lib/register/bundle/materials"
const [modelPath, datasetPath, entryPath, outPath, target, problem, aasTool] = process.argv.slice(2)
const model = new File([readFileSync(modelPath)], modelPath.split("/").pop()!)
const dataset = new File([readFileSync(datasetPath)], datasetPath.split("/").pop()!)
const head = await readDatasetHead(dataset, target)
if (!head.ok) throw new Error(head.reason)
const judged = judgeMaterials({ modelFileName: model.name, entry: null, requirements: null, input: tableRead(autoTable(head, null, {})),
  answer: null, answerPicked: false, target, problem, classValues: [], aasTool })
if (!judged.materials) throw new Error(judged.gap ?? "materials missing")
const zip = await assembleBundle(model, judged.materials, readFileSync(entryPath, "utf8"))
writeFileSync(outPath, Buffer.from(await zip.arrayBuffer()))
console.log(JSON.stringify({ name: zip.name, bytes: zip.size, columns: judged.materials.columns, target: judged.materials.target, input: judged.materials.inputJson }))
