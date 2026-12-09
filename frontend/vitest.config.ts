// registry 0267: v1 에 단위 시험 틀이 없어 lib 의 순수 함수 시험만 돌리는 최소 설정(우리 화면 reg-v1 의 설정에서 globalSetup 을 뺌).
import path from "node:path"

import { defineConfig } from "vitest/config"

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname) },
  },
  test: {
    environment: "node",
    // registry 0279: app/api 중계 시험도 돌린다(행위자 머리글 위조 막기).
    // registry 0275: 프로그램 출력 칸 시험(components) 도 돌린다. 화면 없이(node) 서버 그리기까지만.
    include: ["lib/**/*.test.ts", "components/**/*.test.ts", "app/**/*.test.ts"],
  },
})
