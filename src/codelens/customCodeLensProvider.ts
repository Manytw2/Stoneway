// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import * as vscode from "vscode";
import { readLeetCodeHeader } from "../execution/leetcodeHeader";
import { inspectSubmissionRange } from "../execution/submissionMarkers";
import { problemCatalog } from "../problems/problemCatalog";
import { getEditorShortcuts, getLeetCodeApp } from "../utils/settingUtils";

export class CustomCodeLensProvider implements vscode.CodeLensProvider {

    private onDidChangeCodeLensesEmitter: vscode.EventEmitter<void> = new vscode.EventEmitter<void>();

    get onDidChangeCodeLenses(): vscode.Event<void> {
        return this.onDidChangeCodeLensesEmitter.event;
    }

    public refresh(): void {
        this.onDidChangeCodeLensesEmitter.fire();
    }

    public provideCodeLenses(document: vscode.TextDocument): vscode.ProviderResult<vscode.CodeLens[]> {
        const shortcuts: string[] = getEditorShortcuts();
        if (!shortcuts) {
            return;
        }

        const content: string = document.getText();
        const header = readLeetCodeHeader(content);
        if (!header) {
            return undefined;
        }

        const submissionRange = inspectSubmissionRange(content, document.languageId);
        const canSubmit = !("issue" in submissionRange);
        let codeLensLine = document.lineCount - 1;
        if ("endLine" in submissionRange) {
            codeLensLine = submissionRange.endLine;
        } else {
            for (let i = document.lineCount - 1; i >= 0; i--) {
                if (document.lineAt(i).text.includes("@lc code=end")) {
                    codeLensLine = i;
                    break;
                }
            }
        }
        const range: vscode.Range = new vscode.Range(codeLensLine, 0, codeLensLine, 0);
        const codeLens: vscode.CodeLens[] = [];

        if (canSubmit && shortcuts.indexOf("submit") >= 0) {
            codeLens.push(new vscode.CodeLens(range, {
                title: "Submit",
                command: "stoneway.submitSolution",
                arguments: [document.uri],
            }));
        }

        if (canSubmit && shortcuts.indexOf("test") >= 0) {
            codeLens.push(new vscode.CodeLens(range, {
                title: "Test",
                command: "stoneway.testSolution",
                arguments: [document.uri],
            }));
        }

        const problem = shortcuts.includes("star") && header.app === getLeetCodeApp() ? problemCatalog.getById(header.id) : undefined;
        if (problem) {
            codeLens.push(new vscode.CodeLens(range, {
                title: problem.isFavorite ? "Unstar" : "Star",
                command: problem.isFavorite ? "stoneway.removeFavorite" : "stoneway.addFavorite",
                arguments: [problem],
            }));
        }

        return codeLens;
    }
}

export const customCodeLensProvider: CustomCodeLensProvider = new CustomCodeLensProvider();
