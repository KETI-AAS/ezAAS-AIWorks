// 묶음 시작에 한 번: 엔진 계약 문서를 읽어 모든 시험 파일에 넘긴다(lib/de/contract-doc.ts 머리 주석).
// 읽기가 실패하면 넘기지 않는다 — 계약을 읽는 시험 파일만 그 자리에서 다시 읽다 같은 까닭으로 실패한다(묶음 전체를 세우지 않음).
import type { TestProject } from "vitest/node"

import { loadDeContract } from "./lib/de/contract-doc"

export default function setup(project: TestProject) {
  try {
    project.provide("deContract", loadDeContract())
  } catch {
    // 시험 파일 쪽 readDeContract 가 다시 읽고 그 오류를 그 시험의 실패로 보인다
  }
}
