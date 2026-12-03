import * as vscode from "vscode";
import { authManager } from "../../account/authManager";
import { fetchAccountProfile, fetchSubmissionCalendar } from "../../account/accountProfile";
import type { AccountProfile } from "../../account/types";
import { LeetCodeApp, UserStatus } from "../../shared";
import { getLeetCodeApp, getLeetCodeEndpoint } from "../../utils/settingUtils";
import { AccountCalendarState, AccountCommand, AccountMessage, AccountState, readAccountAction } from "../protocol/account";
import { openLeetCodeLink } from "./openLeetCodeLink";
import { renderWebviewHtml } from "./renderWebviewHtml";

const accountCommands: Record<AccountCommand, string> = {
    signout: "stoneway.signout",
    endpoint: "stoneway.toggleLeetCodeCn",
    sessions: "stoneway.manageSessions",
};

type ProfileRequest = { user: string; loading: boolean; profile?: AccountProfile };
type CalendarRequest = { user: string; state: AccountCalendarState };

export class AccountPanel implements vscode.Disposable {
    public static readonly viewType = "stoneway.loginStatus";
    private panel?: vscode.WebviewPanel;
    private pendingLock = false;
    private requestedViewColumn = vscode.ViewColumn.Beside;
    private accountEndpoint = this.endpoint();
    private loading = true;
    private busy?: AccountState["busy"];
    private error?: string;
    private profileRequest?: ProfileRequest;
    private calendarRequest?: CalendarRequest;
    private readonly subscription: vscode.Disposable;

    public constructor(private readonly extensionUri: vscode.Uri, ready: Promise<void>) {
        const updateAccount = () => {
            this.accountEndpoint = this.endpoint();
            this.profileRequest = undefined;
            this.calendarRequest = undefined;
            this.postState();
        };
        authManager.on("statusChanged", updateAccount);
        this.subscription = vscode.Disposable.from(
            new vscode.Disposable(() => authManager.removeListener("statusChanged", updateAccount)),
            vscode.workspace.onDidChangeConfiguration((event) => {
                if (event.affectsConfiguration("stoneway.endpoint")) {
                    this.profileRequest = undefined;
                    this.calendarRequest = undefined;
                    this.postState();
                }
            }),
        );
        void ready.then(() => this.finishLoading(), (error: Error) => this.finishLoading(error.message));
    }

    public get viewColumn(): vscode.ViewColumn | undefined {
        return this.panel?.viewColumn;
    }

    public open(viewColumn = vscode.ViewColumn.Beside): void {
        this.requestedViewColumn = viewColumn;
        if (this.panel) {
            this.pendingLock = true;
            this.panel.reveal(this.panel.viewColumn);
            if (this.panel.active) {
                this.pendingLock = false;
                void this.lockOwnEditorGroup(this.panel, this.panel.viewColumn ?? viewColumn);
            }
            if (!this.profileRequest?.loading) {
                this.profileRequest = undefined;
            }
            this.postState(true);
            return;
        }
        const root = vscode.Uri.joinPath(this.extensionUri, "out", "webview");
        const panel = vscode.window.createWebviewPanel(AccountPanel.viewType, "登录状态", viewColumn, {
            enableScripts: true,
            localResourceRoots: [root],
        });
        this.attachPanel(panel, viewColumn, true);
    }

    public restore(panel: vscode.WebviewPanel): void {
        if (this.panel) {
            panel.dispose();
            this.panel.reveal(this.panel.viewColumn);
            return;
        }
        const root = vscode.Uri.joinPath(this.extensionUri, "out", "webview");
        panel.title = "登录状态";
        panel.webview.options = {
            enableScripts: true,
            localResourceRoots: [root],
        };
        this.attachPanel(panel, panel.viewColumn ?? vscode.ViewColumn.Beside, false);
    }

    private attachPanel(panel: vscode.WebviewPanel, viewColumn: vscode.ViewColumn, lockGroup: boolean): void {
        this.panel = panel;
        this.pendingLock = lockGroup;
        const messageSubscription = panel.webview.onDidReceiveMessage((message: unknown) => this.receive(message));
        const viewStateSubscription = panel.onDidChangeViewState((event) => {
            if (event.webviewPanel.active && this.pendingLock) {
                this.pendingLock = false;
                void this.lockOwnEditorGroup(event.webviewPanel, this.requestedViewColumn);
            }
        });
        panel.onDidDispose(() => {
            messageSubscription.dispose();
            viewStateSubscription.dispose();
            if (this.panel === panel) {
                this.panel = undefined;
                this.pendingLock = false;
                this.profileRequest = undefined;
                this.calendarRequest = undefined;
            }
        });
        panel.webview.html = renderWebviewHtml(panel.webview, this.extensionUri, "account");
        if (lockGroup && panel.active) {
            this.pendingLock = false;
            void this.lockOwnEditorGroup(panel, viewColumn);
        }
    }

    public dispose(): void {
        this.panel?.dispose();
        this.subscription.dispose();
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

    private endpoint(): LeetCodeApp {
        return getLeetCodeApp();
    }

    private finishLoading(error?: string): void {
        this.loading = false;
        this.error = error;
        this.postState();
    }

    private isSignedIn(endpoint: LeetCodeApp): boolean {
        return this.accountEndpoint === endpoint && authManager.getStatus() === UserStatus.SignedIn;
    }

    private profileUrl(endpoint: LeetCodeApp, user?: string): string | undefined {
        if (endpoint === "leetcode.cn" && user && user !== "." && user !== "..") {
            return `https://leetcode.cn/u/${encodeURIComponent(user)}/`;
        }
        return undefined;
    }

    private postState(refreshCalendar = false): void {
        if (!this.panel) {
            return;
        }
        const endpoint = this.endpoint();
        const signedIn = this.isSignedIn(endpoint);
        const user = signedIn ? authManager.getUser() : undefined;
        const profileUrl = this.profileUrl(endpoint, user);
        if (!this.loading && user && profileUrl) {
            if (this.profileRequest?.user !== user) {
                void this.loadProfile(user);
            }
            if (this.calendarRequest?.user !== user) {
                void this.loadCalendar(user);
            } else if (refreshCalendar && !this.calendarRequest.state.loading) {
                void this.loadCalendar(user, this.calendarRequest.state.year);
            }
        }
        const profileRequest = profileUrl ? this.profileRequest : undefined;
        const state: AccountState = {
            endpoint,
            signedIn,
            user,
            loading: this.loading,
            busy: this.busy,
            error: this.error,
            profileUrl,
            profile: profileRequest?.profile,
            profileLoading: profileRequest?.loading,
            calendar: profileUrl ? this.calendarRequest?.state : undefined,
        };
        const message: AccountMessage = { type: "state", state };
        void this.panel.webview.postMessage(message);
    }

    private async loadProfile(user: string): Promise<void> {
        const request: ProfileRequest = { user, loading: true };
        this.profileRequest = request;
        try {
            request.profile = await fetchAccountProfile(user);
        } catch {
            // The account controls and profile link are still available.
        }
        request.loading = false;
        if (this.profileRequest === request) {
            this.postState();
        }
    }

    private async loadCalendar(user: string, year?: number): Promise<void> {
        const activeYears = this.calendarRequest?.user === user ? this.calendarRequest.state.activeYears : [];
        const request: CalendarRequest = { user, state: { year, activeYears, loading: true } };
        this.calendarRequest = request;
        try {
            const data = await fetchSubmissionCalendar(user, year);
            request.state = { year, activeYears: data.activeYears, data, loading: false };
        } catch (error) {
            request.state = {
                year,
                activeYears,
                loading: false,
                error: error instanceof Error ? error.message : "暂时无法读取提交记录。",
            };
        }
        if (this.calendarRequest === request) {
            this.postState();
        }
    }

    private async receive(message: unknown): Promise<void> {
        const action = readAccountAction(message);
        if (!action) {
            return;
        }
        if (action.type === "ready") {
            this.postState();
            return;
        }
        if (action.type === "openLoginPage") {
            const endpoint = this.endpoint();
            if (action.endpoint === endpoint && !this.isSignedIn(endpoint)) {
                await openLeetCodeLink(endpoint === "leetcode.cn" ? "https://leetcode.cn/" : "https://leetcode.com/");
            }
            return;
        }
        if (action.type === "openExternal") {
            const endpoint = this.endpoint();
            if (this.isSignedIn(endpoint) && action.url === this.profileUrl(endpoint, authManager.getUser())) {
                await openLeetCodeLink(action.url);
            }
            return;
        }
        if (action.type === "selectCalendarYear") {
            const request = this.calendarRequest;
            const { year } = action;
            if (!this.isSignedIn("leetcode.cn") || this.endpoint() !== "leetcode.cn"
                || !request || request.user !== authManager.getUser()
                || (year !== undefined && !request.state.activeYears.includes(year))
                || (request.state.year === year && (request.state.loading || request.state.data))) {
                return;
            }
            void this.loadCalendar(request.user, year);
            this.postState();
            return;
        }
        if (this.loading || this.busy) {
            return;
        }
        if (action.type === "signInWithCookie"
            && (action.endpoint !== this.endpoint() || this.isSignedIn(action.endpoint))) {
            return;
        }
        this.busy = action.type;
        this.error = undefined;
        this.postState();
        try {
            if (action.type === "signInWithCookie") {
                await authManager.signInWithCookie(action.input, getLeetCodeEndpoint());
            } else {
                await vscode.commands.executeCommand(accountCommands[action.command]);
            }
        } catch (error) {
            this.error = action.type === "signInWithCookie" && error instanceof Error
                ? error.message
                : "未能完成账号操作，请查看 Stoneway 输出后重试。";
        } finally {
            this.busy = undefined;
            this.postState();
        }
    }
}
