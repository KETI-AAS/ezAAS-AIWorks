// 브라우저에서 CSV 글을 파일로 내려받게 한다(DOM 을 쓴다).
export function downloadCsv(text: string, fileName = "추론결과.csv") {
  // 엑셀이 한글을 깨뜨리지 않도록 맨 앞에 BOM 을 붙인다.
  const url = URL.createObjectURL(new Blob(["﻿", text], { type: "text/csv;charset=utf-8" }))
  const a = document.createElement("a")
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
