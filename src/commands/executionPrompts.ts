// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import * as vscode from "vscode";
import type { ExecutionBlocked } from "../execution/prepareExecution";
import { promptForSignIn } from "../utils/uiUtils";

const rangeMessages = {
    missing: "缺少提交范围标记，请用 @lc code=start 和 @lc code=end 标记要提交的代码。",
    invalid: "提交范围标记不完整或无效，请保留一对顺序正确的 @lc code=start 和 @lc code=end。",
    empty: "提交范围为空，请在 @lc code=start 和 @lc code=end 之间填写解题代码。",
};

export async function handleExecutionBlocked(blocked: ExecutionBlocked): Promise<void> {
    switch (blocked.status) {
        case "cancelled":
            return;
        case "signInRequired":
            void promptForSignIn();
            return;
        case "unknownProblem":
            void vscode.window.showErrorMessage("未识别题号，请补齐题目注释或使用原版带题号的文件名。");
            return;
        case "unknownLanguage":
            void vscode.window.showErrorMessage("未识别提交语言，请检查 @lc 注释或文件扩展名。");
            return;
        case "wrongSite":
            void vscode.window.showErrorMessage(`文件属于 ${blocked.fileApp}，当前连接为 ${blocked.currentApp}。请先切换站点。`);
            return;
        case "modifiedAfterSave":
            void vscode.window.showWarningMessage("文件在保存后又有修改，请重新运行。");
            return;
        case "invalidRange": {
            const message = rangeMessages[blocked.issue];
            const repair = "补齐提交范围";
            if (!blocked.repairUri) {
                void vscode.window.showWarningMessage(message);
                return;
            }
            if (await vscode.window.showWarningMessage(message, repair) === repair) {
                await vscode.commands.executeCommand("stoneway.annotateProblem", blocked.repairUri);
            }
        }
    }
}
