"use client"

import { useJobOutput, type JobOutputView } from "@/hooks/use-job-output"

// 학습 화면이 쓰는 이름 · 형을 그대로 둔다. 몸은 use-job-output.
export type TrainOutputView = JobOutputView

// 학습 잡의 프로그램 출력 줄.
export const useTrainOutput = (jobId: number): TrainOutputView => useJobOutput("train-runs", jobId)
