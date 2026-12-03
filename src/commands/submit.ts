// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import type * as vscode from "vscode";
import { createExecutionContext, createExecutionReport, failedExecutionReport, isAcceptedSubmission } from "../execution/executionReport";
import { runJudge } from "../execution/judge";
import { prepareExecution } from "../execution/prepareExecution";
import type { ExecutionContext, ExecutionOutput } from "../execution/types";
import { outputChannel } from "../utils/outputChannel";
import { createLeetCodeClient, isAuthenticationError } from "../client/httpClient";
import { problemCatalog } from "../problems/problemCatalog";
import { DialogType, promptForOpenOutputChannel, promptForSignIn } from "../utils/uiUtils";
import { handleExecutionBlocked } from "./executionPrompts";

export async function submitSolution(uri: vscode.Uri | undefined, output: ExecutionOutput): Promise<void> {
    let context: ExecutionContext | undefined;
    try {
        const client = createLeetCodeClient();
        const execution = await prepareExecution(uri);
        if (execution.status !== "ready") {
            await handleExecutionBlocked(execution);
            return;
        }
        context = createExecutionContext(execution.file, "submit");
        output.start(context);
        const receipt = await runJudge(client, execution, "submit");
        if (!client.isCurrent()) {
            output.report(failedExecutionReport(context, "站点或登录会话已更改，请重新提交。"));
            return;
        }
        output.report(createExecutionReport(context, receipt));
        if (isAcceptedSubmission(receipt.actual)) {
            void problemCatalog.refresh(true);
        }
    } catch (error) {
        if (isAuthenticationError(error)) {
            if (context) {
                output.report(failedExecutionReport(context, "登录会话失效，请重新登录后再次点击 Submit。"));
            }
            await promptForSignIn();
            return;
        }
        if (context) {
            output.report(failedExecutionReport(context, "正式提交失败，请查看 Stoneway 输出。"));
        }
        outputChannel.appendLine(String(error));
        await promptForOpenOutputChannel("Failed to submit the solution. Please open the output channel for details.", DialogType.error);
    }
}
