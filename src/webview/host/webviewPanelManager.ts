import * as vscode from "vscode";
import type { WebviewPanel } from "./webviewPanel";

interface TabLike {
    readonly input?: { readonly viewType?: string };
}

interface TabGroupLike {
    readonly viewColumn: vscode.ViewColumn;
    readonly isActive: boolean;
    readonly tabs: readonly TabLike[];
}

interface TabGroupsApi {
    readonly all: readonly TabGroupLike[];
    readonly activeTabGroup?: TabGroupLike;
    onDidChangeTabGroups(listener: (event: { readonly opened: readonly TabGroupLike[] }) => unknown): vscode.Disposable;
}

export class WebviewPanelManager {
    private readonly panels = new Set<WebviewPanel>();
    private adjustingLayout = false;

    public register(panel: WebviewPanel): void {
        this.panels.add(panel);
    }

    public resolveViewColumn(exclude?: WebviewPanel): vscode.ViewColumn {
        for (const panel of this.panels) {
            if (panel !== exclude && panel.viewColumn !== undefined) {
                return panel.viewColumn;
            }
        }
        return vscode.ViewColumn.Beside;
    }

    public registerSerializers(): vscode.Disposable {
        const registrations = Array.from(this.panels).map((panel) =>
            vscode.window.registerWebviewPanelSerializer(panel.viewType, {
                deserializeWebviewPanel: async (webviewPanel) => {
                    panel.restore(webviewPanel);
                },
            }),
        );
        return vscode.Disposable.from(...registrations);
    }

    public registerLayoutGuard(): vscode.Disposable {
        const disposables: vscode.Disposable[] = [];
        let timer: NodeJS.Timeout | undefined;
        const tabGroups = (vscode.window as unknown as { tabGroups?: TabGroupsApi }).tabGroups;
        if (tabGroups?.onDidChangeTabGroups) {
            disposables.push(
                new vscode.Disposable(() => {
                    if (timer) {
                        clearTimeout(timer);
                        timer = undefined;
                    }
                }),
                tabGroups.onDidChangeTabGroups((event) => {
                    if (!event.opened.length || this.adjustingLayout) {
                        return;
                    }
                    if (timer) {
                        clearTimeout(timer);
                    }
                    timer = setTimeout(() => {
                        timer = undefined;
                        if (this.adjustingLayout) {
                            return;
                        }
                        const webviewGroup = tabGroups.all.find((group) => this.isManagedWebviewGroup(group));
                        if (!webviewGroup) {
                            return;
                        }
                        const hasNonWebviewOnRight = tabGroups.all.some((group) =>
                            group.viewColumn > webviewGroup.viewColumn && !this.isManagedWebviewGroup(group),
                        );
                        if (!hasNonWebviewOnRight) {
                            return;
                        }
                        const activeColumn = tabGroups.activeTabGroup?.viewColumn;
                        const command = activeColumn === webviewGroup.viewColumn
                            ? "workbench.action.moveActiveEditorGroupRight"
                            : typeof activeColumn === "number" && activeColumn > webviewGroup.viewColumn
                                ? "workbench.action.moveActiveEditorGroupLeft"
                                : undefined;
                        if (!command) {
                            return;
                        }
                        this.adjustingLayout = true;
                        void Promise.resolve(vscode.commands.executeCommand(command))
                            .finally(() => {
                                this.adjustingLayout = false;
                            });
                    }, 50);
                }),
            );
        }
        disposables.push(vscode.window.onDidChangeActiveTextEditor((editor) => {
            if (!editor || editor.viewColumn === undefined || this.adjustingLayout) {
                return;
            }
            const sharedPanels = Array.from(this.panels).filter((panel) => panel.viewColumn === editor.viewColumn);
            if (!sharedPanels.length) {
                return;
            }
            const targetColumn = (editor.viewColumn + 1) as vscode.ViewColumn;
            this.adjustingLayout = true;
            try {
                for (const panel of sharedPanels) {
                    panel.moveToColumn(targetColumn);
                }
            } finally {
                this.adjustingLayout = false;
            }
        }));
        return vscode.Disposable.from(...disposables);
    }

    private isManagedWebviewGroup(group: TabGroupLike): boolean {
        if (!group.tabs.length) {
            return false;
        }
        const managedViewTypes = Array.from(this.panels, (panel) => panel.viewType);
        return group.tabs.every((tab) => {
            const viewType = tab.input?.viewType;
            return typeof viewType === "string"
                && managedViewTypes.some((managed) => viewType.includes(managed));
        });
    }
}
