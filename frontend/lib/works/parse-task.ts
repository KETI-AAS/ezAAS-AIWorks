import type { TaskType } from "@/lib/data-source/contract"

const TASKS: Record<TaskType, true> = {
  "Object Detection": true,
  Segmentation: true,
  Classification: true,
  OCR: true,
  "Anomaly Detection": true,
  Regression: true,
  Forecasting: true,
  Optimization: true,
  기타: true,
}

export function parseTask(value?: string | null): TaskType | null {
  return value && Object.hasOwn(TASKS, value) ? (value as TaskType) : null
}
