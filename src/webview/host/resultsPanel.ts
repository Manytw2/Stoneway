// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import * as vscode from "vscode";
import { readSolutionFile } from "../../execution/solutionFile";
import type { ExecutionContext, ExecutionOutput, ExecutionReport, PracticeFile } from "../../execution/types";
import type { ProblemDetailsLoader } from "../../problems/problemDetails";
import { getLeetCodeApp } from "../../utils/settingUtils";
import { readResultsAction, ResultsMessage, ResultsState } from "../protocol/results";
import { openLeetCodeLink } from "./openLeetCodeLink";
import type { PracticeSession } from "./practiceSession";
import { WebviewPanel } from "./webviewPanel";
import type { WebviewPanelManager } from "./webviewPanelManager";

export class ResultsPanel extends WebviewPanel implements ExecutionOutput {
    public static readonly viewType = "stoneway.submission";
    public readonly viewType = ResultsPanel.viewType;
    protected readonly title = "用例与结果";
    protected readonly entry = "results";
    protected readonly preserveFocus = true;
    protected readonly retainContextWhenHidden = true;

    private document?: vscode.TextDocument;
    private file?: PracticeFile;
    private error?: string;
    private readonly subscriptions: vscode.Disposable[] = [];
    private readonly reports = new Map<string, ExecutionReport>();
    private readonly latestReports = new Map<string, ExecutionReport>();
    private readonly running = new Map<string, ExecutionContext>();
    private readonly latestRequests = new Map<string, string>();
    private loadVersion = 0;

    public constructor(
        extensionUri: vscode.Uri,
        private readonly session: PracticeSession,
        private readonly details: Pick<ProblemDetailsLoader, "loadId">,
        manager: WebviewPanelManager,
    ) {
        super(extensionUri, manager);
        this.subscriptions.push(
            session.onDidChange(() => this.postState()),
            vscode.window.onDidChangeActiveTextEditor((editor) => this.rememberEditor(editor)),
            vscode.workspace.onDidChangeTextDocument(({ document }) => {
                if (document === this.document) {
                    this.rememberDocument(document);
                }
            }),
            vscode.workspace.onDidCloseTextDocument((document) => {
                if (document === this.document) {
                    this.document = undefined;
                    this.file = undefined;
                    this.loadVersion++;
                    this.postState();
                }
            }),
        );
        this.rememberEditor(vscode.window.activeTextEditor);
    }

    public refreshProblem(): void {
        if (this.document && this.file && this.error && !this.session.getProblem(this.file.app, this.file.problemId)) {
            this.rememberDocument(this.document, true);
        }
    }

    public start(context: ExecutionContext): void {
        const key = this.requestKey(context);
        this.latestRequests.set(key, context.requestId);
        this.running.delete(key);
        this.running.set(key, context);
        this.error = undefined;
        this.open();
        this.postState();
    }

    public report(report: ExecutionReport): void {
        const key = this.requestKey(report);
        if (this.latestRequests.get(key) !== report.requestId) {
            return;
        }
        this.reports.set(key, report);
        this.latestReports.set(this.fileKey(report.file), report);
        this.running.delete(key);
        this.postState();
    }

    public dispose(): void {
        super.dispose();
        for (const subscription of this.subscriptions) {
            subscription.dispose();
        }
        this.subscriptions.length = 0;
    }

    protected onReveal(): void {
        this.postState();
    }

    private rememberEditor(editor?: vscode.TextEditor): void {
        if (editor?.document.uri.scheme === "file"
            && (editor.document.languageId === "java" || readSolutionFile(editor.document, getLeetCodeApp()))) {
            this.rememberDocument(editor.document);
        }
    }

    private rememberDocument(document: vscode.TextDocument, refresh = false): void {
        const file = readSolutionFile(document, getLeetCodeApp());
        if (!refresh && this.document === document && this.file?.problemId === file?.problemId && this.file?.app === file?.app) {
            return;
        }
        this.document = document;
        this.error = undefined;
        this.file = file;
        const version = ++this.loadVersion;
        this.postState();
        if (!file) {
            return;
        }
        const cached = this.session?.getProblem(file.app, file.problemId);
        if (cached) {
            if (!this.session?.browsedProblem) {
                this.session?.browse(cached);
            }
            return;
        }
        if (!this.details) { return; }
        void this.details.loadId(file.app, file.problemId).then((problem) => {
            if (version === this.loadVersion && !this.session?.browsedProblem) {
                this.session?.browse(problem);
            } else {
                this.session?.remember(problem);
            }
        }, (error) => {
            if (version === this.loadVersion) {
                this.error = error instanceof Error ? error.message : String(error);
                this.postState();
            }
        });
    }

    private postState(): void {
        const file = this.file;
        const key = file ? this.fileKey(file) : undefined;
        const pending = file ? Array.from(this.running.values()).filter((context) => this.fileKey(context.file) === key) : [];
        const state: ResultsState = {
            file,
            problem: file ? this.session?.getProblem(file.app, file.problemId) : undefined,
            selectedCase: file ? this.session?.selectedCaseIndex(file.app, file.problemId) : undefined,
            running: pending[pending.length - 1],
            result: key ? this.latestReports.get(key) : undefined,
            results: file ? {
                test: this.reports.get(`${key}/test`),
                submit: this.reports.get(`${key}/submit`),
            } : undefined,
            error: this.error,
        };
        const message: ResultsMessage = { type: "state", state };
        this.postMessage(message);
    }

    private requestKey(context: ExecutionContext): string {
        return `${this.fileKey(context.file)}/${context.kind}`;
    }

    private fileKey(file: PracticeFile): string {
        return `${file.uri}/${file.app}/${file.problemId}`;
    }

    protected async onMessage(message: unknown): Promise<void> {
        const action = readResultsAction(message);
        if (!action) {
            return;
        }
        if (action.type === "ready") {
            this.postState();
        } else if (action.type === "selectCase" && this.file
            && action.app === this.file.app && action.problemId === this.file.problemId) {
            this.session.selectCase(this.file.app, this.file.problemId, action.index);
        } else if (action.type === "openExternal") {
            await openLeetCodeLink(action.url);
        }
    }
}
