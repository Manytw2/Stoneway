// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import { randomBytes } from "crypto";
import type { JudgeReceipt, JudgeResult } from "./judge";
import type { ExecutionContext, ExecutionReport, PracticeFile } from "./types";

export function createExecutionContext(file: PracticeFile, kind: ExecutionContext["kind"]): ExecutionContext {
    return { requestId: randomBytes(12).toString("hex"), kind, file };
}

export function createExecutionReport(context: ExecutionContext, receipt: JudgeReceipt): ExecutionReport {
    const { actual, expected, input } = receipt;
    const testing = context.kind === "test";
    const status = testing && actual.status_msg === "Accepted" ? "Finished" : actual.status_msg;
    const messages = [status];
    const sections: ExecutionReport["sections"] = {};
    addSection(sections, "Error", [actual.full_compile_error || actual.compile_error, actual.full_runtime_error || actual.runtime_error]);

    if (testing) {
        addSection(sections, "Your Input", input);
        const outputLabel = actual.status_runtime ? `Output (${actual.status_runtime})` : "Output";
        addSection(sections, outputLabel, actual.code_answer);
        addSection(sections, "Expected Answer", expected?.code_answer ?? actual.expected_code_answer);
        addSection(sections, "Stdout", Array.isArray(actual.code_output) ? actual.code_output.join("\n") : actual.code_output);
    } else {
        if (typeof actual.total_correct === "number" && typeof actual.total_testcases === "number") {
            const runtime = actual.status_runtime ? ` (${actual.status_runtime})` : "";
            messages.push(`${actual.total_correct}/${actual.total_testcases} cases passed${runtime}`);
        }
        addSection(sections, "Runtime", actual.status_runtime);
        addSection(sections, "Memory", actual.status_memory);
        if (isAcceptedSubmission(actual)) {
            if (typeof actual.runtime_percentile === "number") {
                messages.push(`Your runtime beats ${actual.runtime_percentile.toFixed(2)} % of ${actual.lang} submissions`);
            }
            if (typeof actual.memory_percentile === "number") {
                messages.push(`Your memory usage beats ${actual.memory_percentile.toFixed(2)} % of ${actual.lang} submissions`);
            }
        } else {
            addSection(sections, "Testcase", actual.last_testcase || actual.input);
            addSection(sections, "Answer", actual.code_output);
            addSection(sections, "Expected Answer", actual.expected_output);
            addSection(sections, "Stdout", actual.std_output);
        }
    }
    return { ...context, messages, sections };
}

export function isAcceptedSubmission(result: JudgeResult): boolean {
    return result.status_msg === "Accepted" && result.run_success !== false && result.total_correct === result.total_testcases;
}

export function failedExecutionReport(context: ExecutionContext, error: string): ExecutionReport {
    return { ...context, messages: [], sections: {}, error };
}

function addSection(sections: ExecutionReport["sections"], label: string, value?: string | Array<string | undefined>): void {
    const values = (Array.isArray(value) ? value : [value]).filter((item): item is string => !!item);
    if (values.length) {
        sections[label] = values;
    }
}
