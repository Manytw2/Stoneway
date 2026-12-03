import type { ExecutionContext, ExecutionReport, PracticeFile } from "../../execution/types";
import type { LeetCodeApp, PracticeProblem } from "../../shared";

export type ResultsState = {
    file?: PracticeFile;
    problem?: PracticeProblem;
    selectedCase?: number;
    running?: ExecutionContext;
    result?: ExecutionReport;
    results?: { test?: ExecutionReport; submit?: ExecutionReport };
    error?: string;
};

export type ResultsAction =
    | { type: "ready" }
    | { type: "selectCase"; index?: number; app: LeetCodeApp; problemId: string }
    | { type: "openExternal"; url: string };

export type ResultsMessage = { type: "state"; state: ResultsState };

export function readResultsAction(message: unknown): ResultsAction | undefined {
    if (!message || typeof message !== "object") {
        return undefined;
    }
    const { type, app, problemId, index, url } = message as Record<string, unknown>;
    if (type === "ready") {
        return { type };
    }
    if (type === "openExternal") {
        return typeof url === "string" ? { type, url } : undefined;
    }
    if (type === "selectCase" && (app === "leetcode" || app === "leetcode.cn")
        && typeof problemId === "string" && (index === undefined || typeof index === "number")) {
        return { type, app, problemId, index };
    }
    return undefined;
}
