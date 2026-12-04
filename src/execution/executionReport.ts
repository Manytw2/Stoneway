// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import { randomBytes } from "crypto";
import type { JudgeReceipt, JudgeResult } from "./judge";
import type { ExecutionContext, ExecutionReport, ExecutionStatusTone, PracticeFile } from "./types";

const statusLabelMap: Record<string, string> = {
    "Accepted": "通过",
    "Wrong Answer": "解答错误",
    "Time Limit Exceeded": "超出时间限制",
    "Memory Limit Exceeded": "超出内存限制",
    "Output Limit Exceeded": "超出输出限制",
    "Runtime Error": "执行出错",
    "Compile Error": "编译错误",
    "Internal Error": "内部错误",
    "Finished": "运行完成",
};

export function createExecutionContext(file: PracticeFile, kind: ExecutionContext["kind"]): ExecutionContext {
    return { requestId: randomBytes(12).toString("hex"), kind, file };
}

export function createExecutionReport(context: ExecutionContext, receipt: JudgeReceipt): ExecutionReport {
    const { actual, expected, input, runtimeDistribution, memoryDistribution } = receipt;
    const testing = context.kind === "test";
    const compileError = actual.full_compile_error || actual.compile_error || undefined;
    const runtimeError = actual.full_runtime_error || actual.runtime_error || undefined;

    const messages: string[] = [];
    const sections: ExecutionReport["sections"] = {};
    addSection(sections, "Error", [compileError, runtimeError]);

    if (testing) {
        const actualOutput = formatOutput(actual.code_answer);
        const expectedOutput = formatOutput(expected?.code_answer ?? actual.expected_code_answer);
        const stdout = formatOutput(actual.code_output);
        let status = actual.status_msg;
        let statusLabel = translateStatus(status);
        let tone: ExecutionStatusTone = resolveTone(status);

        if (!compileError && !runtimeError && actual.status_msg === "Accepted") {
            if (expectedOutput !== undefined && actualOutput !== undefined) {
                const matched = actualOutput.trim() === expectedOutput.trim();
                status = matched ? "Accepted" : "Wrong Answer";
                statusLabel = matched ? "通过" : "解答错误";
                tone = matched ? "accepted" : "rejected";
            } else {
                status = "Finished";
                statusLabel = "运行完成";
                tone = "neutral";
            }
        }

        messages.push(status);
        addSection(sections, "Your Input", input);
        const outputLabel = actual.status_runtime ? `Output (${actual.status_runtime})` : "Output";
        addSection(sections, outputLabel, actualOutput);
        addSection(sections, "Expected Answer", expectedOutput);
        addSection(sections, "Stdout", stdout);

        return {
            ...context,
            status,
            statusLabel,
            tone,
            lang: actual.lang,
            submittedAt: Date.now(),
            runtime: actual.status_runtime,
            memory: actual.status_memory,
            compileError,
            runtimeError,
            input,
            output: actualOutput,
            expected: expectedOutput,
            stdout,
            messages,
            sections,
        };
    }

    const accepted = isAcceptedSubmission(actual);
    const status = actual.status_msg;
    const statusLabel = translateStatus(status);
    const tone: ExecutionStatusTone = accepted ? "accepted" : resolveTone(status);
    messages.push(status);

    if (typeof actual.total_correct === "number" && typeof actual.total_testcases === "number") {
        const runtime = actual.status_runtime ? ` (${actual.status_runtime})` : "";
        messages.push(`${actual.total_correct}/${actual.total_testcases} cases passed${runtime}`);
    }
    addSection(sections, "Runtime", actual.status_runtime);
    addSection(sections, "Memory", actual.status_memory);

    let failedInput: string | undefined;
    let failedOutput: string | undefined;
    let failedExpected: string | undefined;
    let failedStdout: string | undefined;

    if (accepted) {
        if (typeof actual.runtime_percentile === "number") {
            messages.push(`Your runtime beats ${actual.runtime_percentile.toFixed(2)} % of ${actual.lang} submissions`);
        }
        if (typeof actual.memory_percentile === "number") {
            messages.push(`Your memory usage beats ${actual.memory_percentile.toFixed(2)} % of ${actual.lang} submissions`);
        }
    } else {
        failedInput = actual.last_testcase || actual.input || undefined;
        failedOutput = formatOutput(actual.code_output);
        failedExpected = formatOutput(actual.expected_output);
        failedStdout = formatOutput(actual.std_output);
        addSection(sections, "Testcase", failedInput);
        addSection(sections, "Answer", failedOutput);
        addSection(sections, "Expected Answer", failedExpected);
        addSection(sections, "Stdout", failedStdout);
    }

    return {
        ...context,
        status,
        statusLabel,
        tone,
        lang: actual.lang,
        submittedAt: Date.now(),
        passedCases: typeof actual.total_correct === "number" ? actual.total_correct : undefined,
        totalCases: typeof actual.total_testcases === "number" ? actual.total_testcases : undefined,
        runtime: actual.status_runtime,
        runtimeMs: runtimeDistribution?.currentValue,
        runtimePercentile: typeof actual.runtime_percentile === "number" ? actual.runtime_percentile : undefined,
        memory: actual.status_memory,
        memoryKb: memoryDistribution?.currentValue,
        memoryPercentile: typeof actual.memory_percentile === "number" ? actual.memory_percentile : undefined,
        runtimeDistribution,
        memoryDistribution,
        compileError,
        runtimeError,
        input: failedInput,
        output: failedOutput,
        expected: failedExpected,
        stdout: failedStdout,
        messages,
        sections,
    };
}

export function isAcceptedSubmission(result: JudgeResult): boolean {
    return result.status_msg === "Accepted" && result.run_success !== false && result.total_correct === result.total_testcases;
}

export function failedExecutionReport(context: ExecutionContext, error: string): ExecutionReport {
    return {
        ...context,
        status: "Error",
        statusLabel: "执行失败",
        tone: "rejected",
        submittedAt: Date.now(),
        messages: [],
        sections: {},
        error,
    };
}

function translateStatus(status: string): string {
    return statusLabelMap[status] ?? status;
}

function resolveTone(status: string): ExecutionStatusTone {
    if (/^Accepted|通过/i.test(status)) {
        return "accepted";
    }
    if (/Wrong|Error|Failed|Exceeded|错误|出错|失败|超出/i.test(status)) {
        return "rejected";
    }
    return "neutral";
}

function formatOutput(value?: string | string[]): string | undefined {
    if (Array.isArray(value)) {
        const joined = value.join("\n");
        return joined.length ? joined : undefined;
    }
    return value && value.length ? value : undefined;
}

function addSection(sections: ExecutionReport["sections"], label: string, value?: string | Array<string | undefined>): void {
    const values = (Array.isArray(value) ? value : [value]).filter((item): item is string => !!item);
    if (values.length) {
        sections[label] = values;
    }
}
