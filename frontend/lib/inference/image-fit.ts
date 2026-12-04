// 모델이 알린 입력 크기에 이미지를 맞춘다. 크기 값은 [높이, 너비].
export type ImageSize = { height: number; width: number }

const side = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0 && v <= 8192

/** 계약의 input_size → 크기. 없거나 동적(-1 · null)이거나 정수 둘이 아니면 null(지어내지 않는다). */
export function modelSize(inputSize: unknown): ImageSize | null {
  if (!Array.isArray(inputSize) || inputSize.length !== 2 || !inputSize.every(side)) return null
  return { height: inputSize[0] as number, width: inputSize[1] as number }
}

export const fittedName = (name: string, size: ImageSize) => `${name.replace(/\.[^.]*$/, "")}_${size.height}x${size.width}.png`

/** 브라우저 canvas 로 늘이거나 줄인다. 가로세로 비율은 지키지 않고 자르지도 않는다. 결과는 PNG. */
export async function fitImage(file: File, size: ImageSize): Promise<File> {
  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement("canvas")
  canvas.width = size.width
  canvas.height = size.height
  const g = canvas.getContext("2d")
  if (!g) throw new Error("canvas")
  g.imageSmoothingQuality = "high"
  g.drawImage(bitmap, 0, 0, size.width, size.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"))
  if (!blob) throw new Error("canvas")
  return new File([blob], fittedName(file.name, size), { type: "image/png" })
}
