// 2단계: 엑셀 · 모델 묶음 · 빠진 열 · 적은 줄. 앞 파일과 같은 화면을 이어 쓴다.
import fs from "node:fs"

import { BAD, BUNDLE, TABLE } from "../lib/data"
import * as reg from "../lib/register"
import { expect, finalCheck, test } from "../lib/test"

const FEW = "자료가 5줄뿐이에요. 등록은 할 수 있지만 학습 · 성능 확인에는 부족할 수 있어요."

test.describe("2단계 한 화면 — 엑셀 · 모델 · 알림", () => {
  test.beforeEach(async ({ form }) => reg.baseline(form))

  test("등11 시트 둘인 엑셀 — 시트를 바꾸면 읽은 행 수가 바뀐다", async ({ form: { page, watch } }) => {
    await reg.chooseDataset(page, TABLE.twoSheets)
    const line = reg.excelLine(page)
    await expect(line).toContainText("엑셀 시트 〈data〉에서 5행을 읽었어요.")
    await line.locator("select").selectOption({ label: "notes" })
    await finalCheck(watch, () => expect(line).toContainText("엑셀 시트 〈notes〉에서 1행을 읽었어요."))
  })

  test("등12 제목 위 글 · 날짜가 있는 엑셀 — 뺀 줄 수를 말한다", async ({ form: { page, watch } }) => {
    await reg.chooseDataset(page, TABLE.titleRows)
    await finalCheck(watch, () => expect(reg.excelLine(page)).toContainText("제목 줄 위 1줄은 뺐어요."))
  })

  test("등13 모델 자리에 깨진 aasx — 지원하지 않는 형식", async ({ form: { page, watch } }) => {
    await reg.chooseModel(page, BAD.brokenAasx)
    await finalCheck(watch, () => expect(reg.modelError(page)).toContainText("지원하지 않는 형식이에요."))
  })

  test("등31 모델 자리에 .pt 하나 — 받는 형식이라 실행 코드와 함께 묶어 올리라고 말한다", async ({ form: { page, watch } }, info) => {
    const file = info.outputPath("model.pt")
    fs.writeFileSync(file, "e2e")
    await reg.chooseModel(page, file)
    await finalCheck(watch, async () => {
      await expect(reg.modelError(page)).toContainText("PyTorch 모델은 실행 코드(entry.py)와 requirements.txt(torch 포함)를 모델 파일과 함께 zip 묶음으로 올려 주세요")
      await reg.expectNextOff(page)
    })
  })

  test("등14 모델 자리에 실행 파일 없는 묶음 — 묶음 칸이 까닭을 말한다", async ({ form: { page, watch } }) => {
    await reg.chooseModel(page, BUNDLE.noEntry)
    const message = "묶음에 실행 코드(entry.py)가 없어요 — AI 엔진이 모델을 띄울 수 없어요"
    await finalCheck(watch, () => expect(page.getByText(message).filter({ visible: true }).first()).toBeVisible())
  })

  test("등25 Torque 빠진 파일 둘 — 읽은 결과가 없는 입력 열을 말한다", async ({ form: { page, watch } }) => {
    const saysTorque = () => expect(reg.datasetRead(page).locator("[data-read-note]").first()).toHaveText("없는 입력 열: Torque [Nm]")
    await reg.chooseDataset(page, BAD.torqueMissingNoTarget)
    await finalCheck(watch, async () => {
      await saysTorque()
      await reg.chooseDataset(page, TABLE.torqueMissingTrain)
      await saysTorque() // 답 열이 있으면 등록은 할 수 있다 — 알리기만 한다
    })
  })

  test("등27 실행 파일 없는 묶음 · 묶음 아닌 zip — 2단계에서 막는다", async ({ form: { page, watch } }) => {
    await reg.chooseModel(page, BUNDLE.noEntry)
    await finalCheck(watch, async () => {
      await expect(reg.modelError(page)).toHaveText("모델 묶음에 실행 파일(entry.py)이 없어요. 넣어서 다시 묶어 주세요.")
      await reg.expectNextOff(page)
      await reg.chooseModel(page, BUNDLE.notBundle)
      await expect(reg.modelError(page)).toHaveText(
        "모델 묶음이 아니에요. 실행 파일 entry.py 와 모델 파일을 담은 model 폴더를 함께 묶어 올려 주세요.",
      )
      await reg.expectNextOff(page)
    })
  })

  test("등28 5줄 파일 — 적다고 알리고 「다음」 은 켜져 있다", async ({ form: { page, watch } }) => {
    await reg.chooseDataset(page, BAD.fiveRows)
    await reg.expectNextOn(page)
    await finalCheck(watch, () => expect(reg.datasetRead(page).getByText(FEW)).toBeVisible())
  })
})
