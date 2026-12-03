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

export type ExecutionReport = ExecutionContext & {
    messages: string[];
    sections: { [key: string]: string[] };
    error?: string;
};

export type ExecutionOutput = {
    start(context: ExecutionContext): void;
    report(report: ExecutionReport): void;
};
