// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import type * as vscode from "vscode";
import { createExecutionContext, createExecutionReport, failedExecutionReport } from "../execution/executionReport";
import { runJudge } from "../execution/judge";
import { prepareExecution } from "../execution/prepareExecution";
import type { ExecutionContext, ExecutionOutput } from "../execution/types";
import { outputChannel } from "../utils/outputChannel";
import { createLeetCodeClient, isAuthenticationError } from "../client/httpClient";
import type { LeetCodeApp, PracticeCase } from "../shared";
import { DialogType, promptForOpenOutputChannel, promptForSignIn } from "../utils/uiUtils";
import { handleExecutionBlocked } from "./executionPrompts";

export async function testSolution(
    uri: vscode.Uri | undefined,
    session: { selectedCase(app: LeetCodeApp, id: string): PracticeCase | undefined },
    output: ExecutionOutput,
): Promise<void> {
    let context: ExecutionContext | undefined;
    try {
        const client = createLeetCodeClient();
        const execution = await prepareExecution(uri);
        if (execution.status !== "ready") {
            await handleExecutionBlocked(execution);
            return;
        }
        context = createExecutionContext(execution.file, "test");
        const input = session.selectedCase(context.file.app, context.file.problemId)?.input;
        output.start(context);
        const receipt = await runJudge(client, execution, "test", input);
        output.report(client.isCurrent() ? createExecutionReport(context, receipt)
            : failedExecutionReport(context, "站点或登录会话已更改，请重新试跑。"));
    } catch (error) {
        if (isAuthenticationError(error)) {
            if (context) {
                output.report(failedExecutionReport(context, "登录会话失效，请重新登录后再次点击 Test。"));
            }
            await promptForSignIn();
            return;
        }
        if (context) {
            output.report(failedExecutionReport(context, "试跑失败，请查看 Stoneway 输出。"));
        }
        outputChannel.appendLine(String(error));
        await promptForOpenOutputChannel("Failed to test the solution. Please open the output channel for details.", DialogType.error);
    }
}
