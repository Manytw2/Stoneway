import type { LeetCodeApp } from "../shared";

export type PracticeFile = {
    uri: string;
    name: string;
    problemId: string;
    app: LeetCodeApp;
};

export type ExecutionContext = {
    requestId: string;
    kind: "test" | "submit";
    file: PracticeFile;
};

export type DistributionBin = {
    value: number;
    label: string;
    percentage: number;
};

export type MetricDistribution = {
    bins: DistributionBin[];
    currentValue?: number;
};

export type ExecutionStatusTone = "accepted" | "rejected" | "neutral";

export type ExecutionReport = ExecutionContext & {
    status: string;
    statusLabel: string;
    tone: ExecutionStatusTone;
    lang?: string;
    submittedAt?: number;
    passedCases?: number;
    totalCases?: number;
    runtime?: string;
    runtimeMs?: number;
    runtimePercentile?: number;
    memory?: string;
    memoryKb?: number;
    memoryPercentile?: number;
    runtimeDistribution?: MetricDistribution;
    memoryDistribution?: MetricDistribution;
    compileError?: string;
    runtimeError?: string;
    input?: string;
    output?: string;
    expected?: string;
    stdout?: string;
    messages: string[];
    sections: { [key: string]: string[] };
    error?: string;
};

export type ExecutionOutput = {
    start(context: ExecutionContext): void;
    report(report: ExecutionReport): void;
};
