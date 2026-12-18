// 출처: develop 535096b frontend/app/api/bundle-entry/route.ts
import { readFile } from "node:fs/promises"
import path from "node:path"

// 화면이 세 칸으로 묶음을 지을 때 넣는 실행 코드 본(assets/bundle/entry.py)을 그대로 내준다(카드 0226).
// force-static: 빌드 때 한 번 읽어 담는다 — 실행 때 assets/ 폴더가 필요 없다(컨테이너 이미지는 .next 만 가진다).
export const dynamic = "force-static"
export const runtime = "nodejs"

export async function GET(): Promise<Response> {
  const text = await readFile(path.join(process.cwd(), "assets", "bundle", "entry.py"), "utf8")
  return new Response(text.replace(/\r\n/g, "\n"), { headers: { "Content-Type": "text/x-python; charset=utf-8" } })
}
