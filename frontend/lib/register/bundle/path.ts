// 모델 패키지의 올리기 방법(묶음 / 하나씩)을 바꿀 때 비울 파일과 알림 글, 파일 물음마다의 「채워졌나」(카드 0237). React 없음.
import type { Judged } from "@/lib/register/bundle/materials"
import type { ReferenceRead } from "@/lib/register/bundle/reference"
import type { ModelPath } from "@/lib/register/question-flow"
import type { BundleSteps } from "@/lib/register/step2-ready"

export type PathSlot = "zip" | "model" | "entry" | "requirements" | "refInput" | "refAnswer"

const SLOTS_OF: Record<ModelPath, readonly PathSlot[]> = {
  zip: ["zip"],
  files: ["model", "entry", "requirements", "refInput", "refAnswer"],
}

/** next 를 고를 때 비울 칸(다른 방법의 칸 중 파일이 있는 것). keepAnswer 면 기준 답은 둔다 — 라벨을 그 파일에서 채웠으면 비울 때 라벨도 지워진다. */
export function droppedOnPick(next: ModelPath, picked: Record<PathSlot, { name: string } | null>, keepAnswer: boolean): { slot: PathSlot; name: string }[] {
  const other = SLOTS_OF[next === "zip" ? "files" : "zip"]
  return other.flatMap((slot) => {
    const file = picked[slot]
    return file && !(slot === "refAnswer" && keepAnswer) ? [{ slot, name: file.name }] : []
  })
}

export const droppedNote = (names: string[]) => `올리기 방법을 바꿔서 앞에서 고른 파일은 비웠습니다: ${names.join(" · ")}`

export const ZIP_MISSING = "묶음(zip) 파일을 골라야 등록할 수 있습니다."

/** 파일 물음마다 다음으로 갈 수 있나. 읽는 중(읽은 값 null)이면 아직이다. */
export function stepsOf(o: {
  judged: Judged
  zipPicked: boolean
  /** zip 점검의 막는 까닭. 읽는 중이면 seen 이 false. */
  zipSeen: boolean
  zipProblem: string | null
  modelPicked: boolean
  entryPicked: boolean
  input: ReferenceRead | null
  answerPicked: boolean
  answer: ReferenceRead | null
}): BundleSteps {
  const j = o.judged
  return {
    zipFile: o.zipPicked && o.zipSeen && o.zipProblem === null,
    weightsFile: o.modelPicked && j.fileBlock === null,
    entryFile: o.entryPicked || !j.entryNeeded,
    refInputFile: !!o.input?.ok && j.inputGap === null,
    // 답을 올렸으면 짝 입력도 맞아야 한다 — 이 물음에서 입력 파일을 바꿀 수 있다(검수 72)
    refAnswerFile: !o.answerPicked || (!!o.answer?.ok && j.answerGap === null && !!o.input?.ok && j.inputGap === null),
  }
}
