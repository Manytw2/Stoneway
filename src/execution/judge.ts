import { setTimeout } from "timers";
import type { LeetCodeClient } from "../client/httpClient";
import { resolveExecutionQuestion } from "../problems/problemDetails";
import type { ExecutionReady } from "./prepareExecution";
import type { DistributionBin, ExecutionContext, MetricDistribution } from "./types";

type JudgeOutput = string | string[];

export type JudgeResult = {
    state: string;
    status_msg: string;
    run_success?: boolean;
    lang?: string;
    elapsed_time?: number;
    memory?: number;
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

export type JudgeReceipt = {
    actual: JudgeResult;
    expected?: JudgeResult;
    input?: string;
    submissionId?: number;
    runtimeDistribution?: MetricDistribution;
    memoryDistribution?: MetricDistribution;
};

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
    const distributions = !testing && task.submission_id && actual.status_msg === "Accepted" && actual.run_success !== false
        ? await fetchSubmissionDistributions(client, task.submission_id, referer, actual)
        : undefined;
    return {
        actual,
        expected,
        input,
        submissionId: task.submission_id,
        runtimeDistribution: distributions?.runtime,
        memoryDistribution: distributions?.memory,
    };
}

type RuntimeDistributionResponse = {
    runtime_distribution_formatted?: string;
    distribution?: Array<[string | number, number]>;
};

type MemoryDistributionResponse = {
    memory_distribution_formatted?: string;
    distribution?: Array<[string | number, number]>;
};

type SubmissionDetailCom = {
    submissionDetails?: {
        runtimeDistribution?: string;
        memoryDistribution?: string;
    };
};

const submissionDetailQueryCom = `
query submissionDetails($submissionId: Int!) {
    submissionDetails(submissionId: $submissionId) {
        runtimeDistribution
        memoryDistribution
    }
}`;

async function fetchSubmissionDistributions(
    client: LeetCodeClient,
    submissionId: number,
    referer: string,
    actual: JudgeResult,
): Promise<{ runtime?: MetricDistribution; memory?: MetricDistribution } | undefined> {
    try {
        const runtimeMs = parseRuntimeMs(actual);
        const memoryKb = parseMemoryKb(actual);
        if (client.app === "leetcode.cn") {
            const [rtRes, memRes] = await Promise.all([
                client.request<RuntimeDistributionResponse>(
                    `/submissions/api/runtime_distribution/${encodeURIComponent(String(submissionId))}/`,
                    { referer, requireAuth: true },
                ).catch(() => undefined),
                client.request<MemoryDistributionResponse>(
                    `/submissions/api/memory_distribution/${encodeURIComponent(String(submissionId))}/`,
                    { referer, requireAuth: true },
                ).catch(() => undefined),
            ]);
            return {
                runtime: parseDistribution(rtRes?.runtime_distribution_formatted ?? rtRes, "runtime", runtimeMs),
                memory: parseDistribution(memRes?.memory_distribution_formatted ?? memRes, "memory", memoryKb),
            };
        }
        const data = await client.graphql<SubmissionDetailCom>(
            submissionDetailQueryCom,
            { submissionId },
            { referer, requireAuth: true, allowPartialData: true },
        );
        return {
            runtime: parseDistribution(data.submissionDetails?.runtimeDistribution, "runtime", runtimeMs),
            memory: parseDistribution(data.submissionDetails?.memoryDistribution, "memory", memoryKb),
        };
    } catch {
        return undefined;
    }
}

function parseDistribution(
    raw: string | { distribution?: Array<[string | number, number]> } | undefined,
    kind: "runtime" | "memory",
    currentValue?: number,
): MetricDistribution | undefined {
    if (!raw) {
        return undefined;
    }
    try {
        const parsed = typeof raw === "string"
            ? JSON.parse(raw) as { distribution?: Array<[string | number, number]> }
            : raw;
        if (!Array.isArray(parsed.distribution) || !parsed.distribution.length) {
            return undefined;
        }
        const bins: DistributionBin[] = [];
        for (const entry of parsed.distribution) {
            if (!Array.isArray(entry) || entry.length < 2) {
                continue;
            }
            const value = Number(entry[0]);
            const percentage = Number(entry[1]);
            if (!Number.isFinite(value) || !Number.isFinite(percentage)) {
                continue;
            }
            const label = kind === "runtime"
                ? `${Math.round(value)} ms`
                : `${(value / 1024).toFixed(1)} MB`;
            bins.push({ value, label, percentage });
        }
        return bins.length ? { bins, currentValue } : undefined;
    } catch {
        return undefined;
    }
}

function parseRuntimeMs(result: JudgeResult): number | undefined {
    if (typeof result.elapsed_time === "number" && Number.isFinite(result.elapsed_time)) {
        return result.elapsed_time;
    }
    const match = result.status_runtime?.match(/([\d.]+)/);
    return match ? Number(match[1]) : undefined;
}

function parseMemoryKb(result: JudgeResult): number | undefined {
    if (typeof result.memory === "number" && Number.isFinite(result.memory)) {
        return result.memory / 1000;
    }
    const match = result.status_memory?.match(/([\d.]+)\s*(MB|KB)/i);
    if (!match) {
        return undefined;
    }
    const value = Number(match[1]);
    return match[2].toUpperCase() === "MB" ? value * 1024 : value;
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
