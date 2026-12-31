// 화면에서 만든 파일을 내려받게 하기. 한 곳(DOM 을 쓴다).
const KEEP_MS = 60_000

export function saveFile(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  // 곧바로 거두면 브라우저가 파일을 다 받기 전에 주소가 사라질 수 있다
  setTimeout(() => URL.revokeObjectURL(url), KEEP_MS)
}
