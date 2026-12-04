import * as vscode from "vscode";
import { renderWebviewHtml } from "./renderWebviewHtml";
import type { WebviewPanelManager } from "./webviewPanelManager";

export abstract class WebviewPanel implements vscode.Disposable {
    public abstract readonly viewType: string;
    protected abstract readonly title: string;
    protected abstract readonly entry: Parameters<typeof renderWebviewHtml>[2];
    protected readonly preserveFocus: boolean = false;
    protected readonly retainContextWhenHidden: boolean = false;

    protected panel?: vscode.WebviewPanel;
    private pendingLock = false;
    private requestedViewColumn = vscode.ViewColumn.Beside;

    protected constructor(
        protected readonly extensionUri: vscode.Uri,
        private readonly manager: WebviewPanelManager,
    ) {
        this.manager.register(this);
    }

    public get viewColumn(): vscode.ViewColumn | undefined {
        return this.panel?.viewColumn;
    }

    public moveToColumn(viewColumn: vscode.ViewColumn): void {
        if (!this.panel) {
            return;
        }
        this.requestedViewColumn = viewColumn;
        this.panel.reveal(viewColumn, true);
    }

    public open(viewColumn?: vscode.ViewColumn): void {
        const targetColumn = viewColumn ?? this.manager.resolveViewColumn(this);
        this.requestedViewColumn = targetColumn;
        if (this.panel) {
            this.pendingLock = true;
            this.panel.reveal(this.panel.viewColumn, this.preserveFocus);
            if (this.panel.active) {
                this.pendingLock = false;
                void this.lockOwnEditorGroup(this.panel, this.panel.viewColumn ?? targetColumn);
            }
            this.onReveal();
            return;
        }
        const root = vscode.Uri.joinPath(this.extensionUri, "out", "webview");
        const panel = vscode.window.createWebviewPanel(this.viewType, this.title, {
            viewColumn: targetColumn,
            preserveFocus: this.preserveFocus,
        }, {
            enableScripts: true,
            retainContextWhenHidden: this.retainContextWhenHidden,
            localResourceRoots: [root],
        });
        this.attachPanel(panel, targetColumn, true);
    }

    public restore(panel: vscode.WebviewPanel): void {
        if (this.panel) {
            panel.dispose();
            this.panel.reveal(this.panel.viewColumn, this.preserveFocus);
            return;
        }
        const root = vscode.Uri.joinPath(this.extensionUri, "out", "webview");
        panel.title = this.title;
        panel.webview.options = {
            enableScripts: true,
            localResourceRoots: [root],
        };
        this.attachPanel(panel, panel.viewColumn ?? vscode.ViewColumn.Beside, false);
    }

    public dispose(): void {
        this.panel?.dispose();
    }

    protected postMessage(message: unknown): void {
        void this.panel?.webview.postMessage(message);
    }

    protected abstract onMessage(message: unknown): void | Promise<void>;

    protected onReveal(): void {
        // Optional hook for subclasses when an existing panel is revealed.
    }

    protected onPanelDisposed(): void {
        // Optional hook for subclasses when the panel is disposed.
    }

    private attachPanel(panel: vscode.WebviewPanel, viewColumn: vscode.ViewColumn, lockGroup: boolean): void {
        this.panel = panel;
        this.pendingLock = lockGroup;
        const subscriptions: vscode.Disposable[] = [];
        subscriptions.push(
            panel.webview.onDidReceiveMessage((message: unknown) => this.onMessage(message)),
            panel.onDidChangeViewState((event) => {
                if (event.webviewPanel.active && this.pendingLock) {
                    this.pendingLock = false;
                    void this.lockOwnEditorGroup(event.webviewPanel, this.requestedViewColumn);
                }
            }),
            panel.onDidDispose(() => {
                for (const subscription of subscriptions) {
                    subscription.dispose();
                }
                if (this.panel === panel) {
                    this.panel = undefined;
                    this.pendingLock = false;
                    this.onPanelDisposed();
                }
            }),
        );
        panel.webview.html = renderWebviewHtml(panel.webview, this.extensionUri, this.entry);
        if (lockGroup && panel.active) {
            this.pendingLock = false;
            void this.lockOwnEditorGroup(panel, viewColumn);
        }
    }

    private async lockOwnEditorGroup(panel: vscode.WebviewPanel, requestedColumn: vscode.ViewColumn): Promise<void> {
        if (!panel.active) {
            return;
        }
        const tabGroups = (vscode.window as unknown as {
            tabGroups?: { activeTabGroup?: { tabs?: readonly unknown[] } };
        }).tabGroups;
        const tabCount = tabGroups?.activeTabGroup?.tabs?.length;
        if (typeof tabCount === "number" ? tabCount !== 1 : requestedColumn !== vscode.ViewColumn.Beside) {
            return;
        }
        try {
            await vscode.commands.executeCommand("workbench.action.lockEditorGroup");
        } catch {
            // Older VS Code versions do not support locking editor groups.
        }
    }
}
