// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import * as path from "path";
import * as vscode from "vscode";
import { authManager } from "./account/authManager";
import { authStore } from "./account/authStore";
import { registerProblemAnnotation } from "./annotations/annotations";
import { CodeLensController } from "./codelens/codeLensController";
import { customCodeLensProvider } from "./codelens/customCodeLensProvider";
import * as cache from "./commands/cache";
import { switchDefaultLanguage } from "./commands/language";
import { manageSessions } from "./commands/progressSessions";
import * as show from "./commands/show";
import { sortProblems } from "./commands/sortProblems";
import * as star from "./commands/star";
import { submitSolution } from "./commands/submit";
import { switchSite } from "./commands/switchSite";
import { testSolution } from "./commands/test";
import { outputChannel } from "./utils/outputChannel";
import { createJavaTemplate } from "./problems/javaTemplate";
import { problemCatalog } from "./problems/problemCatalog";
import { createProblemDetails } from "./problems/problemDetails";
import { Endpoint, IProblem, UserStatus } from "./shared";
import { getLeetCodeEndpoint } from "./utils/settingUtils";
import TrackData from "./utils/trackingUtils";
import { DialogType, promptForOpenOutputChannel } from "./utils/uiUtils";
import { AccountPanel } from "./webview/host/accountPanel";
import { PracticeSession } from "./webview/host/practiceSession";
import { ResultsPanel } from "./webview/host/resultsPanel";
import { SidebarViewProvider } from "./webview/host/sidebarViewProvider";
import { WebviewPanelManager } from "./webview/host/webviewPanelManager";

const loginStatusCommands = [
    "stoneway.showLoginStatus",
    "stoneway.showLoginStatus.cn.signedIn",
    "stoneway.showLoginStatus.cn.signedOut",
    "stoneway.showLoginStatus.global.signedIn",
    "stoneway.showLoginStatus.global.signedOut",
];

export async function activate(context: vscode.ExtensionContext): Promise<void> {
    const practice = new PracticeSession();
    let initialized: () => void;
    let initializationFailed: (error: Error) => void;
    const ready = new Promise<void>((resolve, reject) => { initialized = resolve; initializationFailed = reject; });
    void ready.catch(() => undefined);
    const details = createProblemDetails(ready);
    const { loadJavaTemplate } = createJavaTemplate(ready);
    const sidebar = new SidebarViewProvider(context.extensionUri, practice, details, ready);
    const panelManager = new WebviewPanelManager();
    const accountPanel = new AccountPanel(context.extensionUri, ready, panelManager);
    const resultsPanel = new ResultsPanel(context.extensionUri, practice, details, panelManager);
    const showLoginStatus = () => accountPanel.open();
    registerProblemAnnotation(context, {
        getBrowsedProblem: () => practice.browsedProblem,
        getProblem: (app, id) => practice.getProblem(app, id),
        loadId: details.loadId,
        loadJavaTemplate,
        refreshCodeLenses: () => customCodeLensProvider.refresh(),
    });
    context.subscriptions.push(
        practice,
        sidebar,
        accountPanel,
        resultsPanel,
        vscode.window.registerWebviewViewProvider("stoneway.practice", sidebar),
        panelManager.registerSerializers(),
        panelManager.registerLayoutGuard(),
        vscode.commands.registerCommand("stoneway.openPractice", async () => {
            await vscode.commands.executeCommand("stoneway.practice.focus");
            resultsPanel.open();
        }),
        vscode.commands.registerCommand("stoneway.signin", showLoginStatus),
        ...loginStatusCommands.map((command) => vscode.commands.registerCommand(command, showLoginStatus)),
    );
    try {
        await authStore.initialize(context);
        problemCatalog.initialize(path.join(context.globalStorageUri.fsPath, "catalog-cache"));
        const updateAccountAction = () => {
            const endpoint = getLeetCodeEndpoint();
            const site = endpoint === Endpoint.LeetCodeCN ? "cn" : "global";
            const signedIn = authManager.getStatus() === UserStatus.SignedIn;
            void vscode.commands.executeCommand("setContext", "stoneway.practice.loginStatus", `${site}.${signedIn ? "signedIn" : "signedOut"}`);
        };
        const accountChanged = () => {
            updateAccountAction();
            if (authManager.getStatus() === UserStatus.SignedIn) { resultsPanel.refreshProblem(); }
            void problemCatalog.refresh();
        };
        authManager.on("statusChanged", accountChanged);
        context.subscriptions.push(
            new vscode.Disposable(() => authManager.removeListener("statusChanged", accountChanged)),
            vscode.workspace.onDidChangeConfiguration((event) => {
                if (event.affectsConfiguration("stoneway.endpoint")) {
                    void authManager.getLoginStatus();
                    updateAccountAction();
                } else if (event.affectsConfiguration("stoneway.useEndpointTranslation")) {
                    void problemCatalog.refresh();
                }
            }),
        );
        updateAccountAction();

        context.subscriptions.push(
            outputChannel,
            problemCatalog,
            vscode.commands.registerCommand("stoneway.deleteCache", () => cache.deleteCache()),
            vscode.commands.registerCommand("stoneway.toggleLeetCodeCn", switchSite),
            vscode.commands.registerCommand("stoneway.signout", () => authManager.signOut()),
            vscode.commands.registerCommand("stoneway.manageSessions", manageSessions),
            vscode.commands.registerCommand("stoneway.showProblem", (node: IProblem) => show.showProblem(node)),
            vscode.commands.registerCommand("stoneway.pickOne", () => show.pickOne()),
            vscode.commands.registerCommand("stoneway.searchProblem", () => show.searchProblem()),
            vscode.commands.registerCommand("stoneway.refreshExplorer", () => problemCatalog.refresh(true)),
            vscode.commands.registerCommand("stoneway.testSolution", (uri?: vscode.Uri) => {
                TrackData.report({
                    event_key: `vscode_runCode`,
                    type: "click",
                    extra: JSON.stringify({
                        path: uri?.path,
                    }),
                });
                return testSolution(uri, practice, resultsPanel);
            }),
            vscode.commands.registerCommand("stoneway.submitSolution", (uri?: vscode.Uri) => {
                TrackData.report({
                    event_key: `vscode_submit`,
                    type: "click",
                    extra: JSON.stringify({
                        path: uri?.path,
                    }),
                });
                return submitSolution(uri, resultsPanel);
            }),
            vscode.commands.registerCommand("stoneway.switchDefaultLanguage", () => switchDefaultLanguage()),
            vscode.commands.registerCommand("stoneway.addFavorite", (node: IProblem) => star.addFavorite(node)),
            vscode.commands.registerCommand("stoneway.removeFavorite", (node: IProblem) => star.removeFavorite(node)),
            vscode.commands.registerCommand("stoneway.problems.sort", sortProblems)
        );

        context.subscriptions.push(new CodeLensController());
        await authManager.getLoginStatus();
        initialized!();
    } catch (error) {
        initializationFailed!(new Error("插件初始化失败，请查看 Stoneway 输出后重新加载窗口。"));
        outputChannel.appendLine(error.toString());
        promptForOpenOutputChannel("Extension initialization failed. Please open output channel for details.", DialogType.error);
    }
}

export function deactivate(): void {
    // Do nothing.
}
