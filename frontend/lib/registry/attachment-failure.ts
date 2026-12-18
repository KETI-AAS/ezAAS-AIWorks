// 서버 전용. 첨부 길 둘이 같이 쓰는 판 번호 규칙과 오류 답(쓰기 6).
import { registryErrorResponse } from "./relay"

export const VERSION_ID = /^[1-9]\d{0,14}$/

export function attachmentFailure(kind: "not_found" | "unreadable" | "bad_package" | "unreachable"): Response {
  switch (kind) {
    case "not_found":
      return registryErrorResponse(404, "attachments.not_found", "등록된 모델 판이 없어요", false)
    case "unreadable":
      return registryErrorResponse(404, "attachments.package_unreadable", "이 모델의 AASX 꾸러미를 읽지 못했어요", false)
    case "bad_package":
      return registryErrorResponse(422, "attachments.bad_package", "AASX 꾸러미를 열지 못했어요", false)
    case "unreachable":
      return registryErrorResponse(503, "attachments.service_unreachable", "모델 등록 서버에 연결하지 못했습니다", true)
  }
}
