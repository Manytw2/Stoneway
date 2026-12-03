// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import * as vscode from "vscode";
import { extname } from "path";
import { authManager } from "../account/authManager";
import { langExt, LeetCodeApp, UserStatus } from "../shared";
import { getLeetCodeApp } from "../utils/settingUtils";
import { readLeetCodeHeader } from "./leetcodeHeader";
import { readSolutionFile } from "./solutionFile";
import { adaptJavaSubmission } from "../annotations/submissionRange";
import { extractSubmission, inspectSubmissionRange, SubmissionRangeIssue } from "./submissionMarkers";
import type { PracticeFile } from "./types";

type FileIssue =
    | { status: "unknownProblem" }
    | { status: "wrongSite"; fileApp: LeetCodeApp; currentApp: LeetCodeApp }
    | { status: "invalidRange"; issue: SubmissionRangeIssue; repairUri?: vscode.Uri };

export type ExecutionBlocked = FileIssue
    | { status: "signInRequired" }
    | { status: "cancelled" }
    | { status: "unknownLanguage" }
    | { status: "modifiedAfterSave" };

export type ExecutionReady = { status: "ready"; file: PracticeFile; code: string; language: string };

export async function prepareExecution(uri: vscode.Uri | undefined): Promise<ExecutionBlocked | ExecutionReady> {
    const target = uri ?? vscode.window.activeTextEditor?.document.uri;
    if (!target) {
        return { status: "cancelled" };
    }

    const document = await vscode.workspace.openTextDocument(target);
    const version = document.version;
    const app = getLeetCodeApp();
    let checked = checkExecutionFile(document, app);
    if (checked.status !== "valid") {
        return checked;
    }
    if (authManager.getStatus() === UserStatus.SignedOut) {
        return { status: "signInRequired" };
    }

    await vscode.window.showTextDocument(document, { preview: false, viewColumn: vscode.ViewColumn.One });
    if (document.isDirty && !await document.save()) {
        void vscode.window.showWarningMessage("Please save the solution file first.");
        return { status: "cancelled" };
    }
    const currentApp = getLeetCodeApp();
    if (document.version !== version || currentApp !== app) {
        checked = checkExecutionFile(document, currentApp);
        if (checked.status !== "valid") {
            return checked;
        }
    }
    if (document.isDirty) {
        return { status: "modifiedAfterSave" };
    }
    if (authManager.getStatus() === UserStatus.SignedOut) {
        return { status: "signInRequired" };
    }

    const language = checked.language ?? languageFromFilename(document.fileName);
    if (!language) {
        return { status: "unknownLanguage" };
    }
    const code = language === "java" ? adaptJavaSubmission(checked.code) : checked.code;
    return { status: "ready", file: checked.file, code, language };
}

function checkExecutionFile(document: vscode.TextDocument, currentApp: LeetCodeApp): FileIssue | {
    status: "valid";
    file: PracticeFile;
    code: string;
    language?: string;
} {
    const file = readSolutionFile(document, currentApp);
    if (!file) {
        return { status: "unknownProblem" };
    }
    if (file.app !== currentApp) {
        return { status: "wrongSite", fileApp: file.app, currentApp };
    }

    const text = document.getText();
    const range = inspectSubmissionRange(text, document.languageId);
    const header = readLeetCodeHeader(text);
    if (!("issue" in range)) {
        return { status: "valid", file, code: extractSubmission(text)!, language: header?.lang };
    }
    const canRepair = document.uri.scheme === "file" && document.languageId === "java" && header?.lang === "java";
    return { status: "invalidRange", issue: range.issue, repairUri: canRepair ? document.uri : undefined };
}

function languageFromFilename(filename: string): string | undefined {
    if (filename.endsWith(".py3") || filename.endsWith(".python3.py")) {
        return "python3";
    }
    const extension = extname(filename).slice(1);
    return Array.from(langExt).find(([, suffix]) => suffix === extension)?.[0];
}
