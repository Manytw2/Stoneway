import { setTimeout } from "timers";
import type { LeetCodeClient } from "../client/httpClient";
import { resolveExecutionQuestion } from "../problems/problemDetails";
import type { ExecutionReady } from "./prepareExecution";
import type { ExecutionContext } from "./types";

type JudgeOutput = string | string[];

export type JudgeResult = {
    state: string;
    status_msg: string;
    run_success?: boolean;
    lang?: string;
    status_runtime?: string;
    runtime_percentile?: number;
    status_memory?: string;
    memory_percentile?: number;
    total_correct?: number;
    total_testcases?: number;
    compile_error?: string;
    full_compile_error?: string;
    runtime_error?: string;
    full_runtime_error?: string;
    input?: string;
    last_testcase?: string;
    code_answer?: JudgeOutput;
    expected_code_answer?: JudgeOutput;
    code_output?: JudgeOutput;
    expected_output?: JudgeOutput;
    std_output?: JudgeOutput;
};

export type JudgeReceipt = { actual: JudgeResult; expected?: JudgeResult; input?: string };

type JudgeTask = { interpret_id?: string; interpret_expected_id?: string; submission_id?: number; error?: string };

const pollIntervalMs = 1000;
const pollTimeoutMs = 120000;

export async function runJudge(
    client: LeetCodeClient,
    execution: ExecutionReady,
    kind: ExecutionContext["kind"],
    selectedInput?: string,
): Promise<JudgeReceipt> {
    if (client.app !== execution.file.app) {
        throw new Error("The LeetCode site changed before execution.");
    }
    const question = await resolveExecutionQuestion(client, execution.file.problemId);
    const testing = kind === "test";
    const input = testing ? selectedInput ?? question.sampleTestCase ?? undefined : undefined;
    if (testing && question.enableRunCode === false) {
        throw new Error("This LeetCode problem does not support Test.");
    }
    if (testing && input === undefined) {
        throw new Error("LeetCode did not return a sample input for Test.");
    }
    const problemPath = `/problems/${encodeURIComponent(question.slug)}/`;
    const referer = `${problemPath}description/`;
    const path = `${problemPath}${testing ? "interpret_solution" : "submit"}/`;
    const data = {
        lang: execution.language,
        question_id: Number(question.questionId),
        test_mode: false,
        typed_code: execution.code,
        ...(testing ? { data_input: input } : { judge_type: "large" }),
    };

    const task = await startJudge(client, path, referer, data);
    const id = testing ? task.interpret_id : task.submission_id;
    if (!id) {
        throw new Error("LeetCode did not return a judge task ID.");
    }
    const [actual, expected] = await Promise.all([
        pollJudge(client, id, referer),
        testing && task.interpret_expected_id ? pollJudge(client, task.interpret_expected_id, referer) : undefined,
    ]);
    return { actual, expected, input };
}

async function startJudge(client: LeetCodeClient, path: string, referer: string, data: unknown): Promise<JudgeTask> {
    for (let attempt = 0; ; attempt++) {
        const task = await client.request<JudgeTask>(path, { method: "POST", data, referer, requireAuth: true });
        if (!task.error) {
            return task;
        }
        if (!task.error.includes("too soon") || attempt === 2) {
            throw new Error(task.error);
        }
        await wait((attempt + 2) * 1000);
    }
}

async function pollJudge(client: LeetCodeClient, id: string | number, referer: string): Promise<JudgeResult> {
    const path = `/submissions/detail/${encodeURIComponent(String(id))}/check/`;
    const deadline = Date.now() + pollTimeoutMs;
    while (Date.now() < deadline) {
        const result = await client.request<JudgeResult>(path, { referer, requireAuth: true });
        if (result.state === "SUCCESS") {
            return result;
        }
        await wait(pollIntervalMs);
    }
    throw new Error("Timed out waiting for the LeetCode judge.");
}

function wait(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
