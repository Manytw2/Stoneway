import { readFileSync } from "fs";
import * as vscode from "vscode";
import { authManager } from "../../account/authManager";
import { problemCatalog } from "../../problems/problemCatalog";
import type { ProblemDetailsLoader } from "../../problems/problemDetails";
import { readQuestionFavorites, readQuestionLikes, setQuestionFavorite, toggleQuestionLike } from "../../problems/questionEngagement";
import { LeetCodeApp, PracticeProblem, UserStatus } from "../../shared";
import { getLeetCodeApp } from "../../utils/settingUtils";
import { CourseLink, readSidebarAction, SidebarMessage, SidebarState } from "../protocol/sidebar";
import { openSidebarLink } from "./openLeetCodeLink";
import type { PracticeSession } from "./practiceSession";
import { renderWebviewHtml } from "./renderWebviewHtml";

export class SidebarViewProvider implements vscode.WebviewViewProvider, vscode.Disposable {
    private view?: vscode.WebviewView;
    private query = "";
    private loading = false;
    private error?: string;
    private searchId = 0;
    private catalogVersion = 0;
    private engagementVersion = 0;
    private accountEndpoint = this.endpoint();
    private catalog?: SidebarState["catalog"];
    private likes?: SidebarState["likes"];
    private favorites?: SidebarState["favorites"];
    private readonly courseLinksBySlug: Map<string, CourseLink[]>;
    private readonly subscriptions: vscode.Disposable[] = [];
    private viewSubscriptions: vscode.Disposable[] = [];

    public constructor(
        private readonly extensionUri: vscode.Uri,
        private readonly session: PracticeSession,
        private readonly details: ProblemDetailsLoader,
        private readonly ready: Promise<void> = Promise.resolve(),
    ) {
        const courseFile = vscode.Uri.joinPath(extensionUri, "resources", "data", "zuo-course.json");
        const course: { byLeetCodeSlug: Record<string, CourseLink[]> } = JSON.parse(readFileSync(courseFile.fsPath, "utf8"));
        this.courseLinksBySlug = new Map(Object.entries(course.byLeetCodeSlug));

        const accountChanged = () => {
            this.accountEndpoint = this.endpoint();
            this.resetCatalog();
            this.resetEngagement();
            if (this.signedIn()) {
                const retry = this.error && this.query;
                this.error = undefined;
                if (retry) {
                    void this.search(retry);
                    return;
                }
            }
            this.postState();
        };
        authManager.on("statusChanged", accountChanged);
        this.subscriptions.push(
            new vscode.Disposable(() => authManager.removeListener("statusChanged", accountChanged)),
            session.onDidChange(() => this.postState()),
            problemCatalog.onDidChange(() => {
                if (this.catalog && !this.catalog.loading && this.signedIn()) {
                    this.catalog = { items: problemCatalog.getAll(), loading: false };
                    this.postState();
                }
            }),
            vscode.workspace.onDidChangeConfiguration((event) => {
                if (event.affectsConfiguration("stoneway.endpoint")) {
                    this.updateTitle();
                    this.searchId++;
                    this.query = "";
                    this.loading = false;
                    this.error = undefined;
                    this.resetCatalog();
                    this.resetEngagement();
                    this.postState();
                } else if (event.affectsConfiguration("stoneway.hideSolved") || event.affectsConfiguration("stoneway.problems.sortStrategy")
                    || event.affectsConfiguration("stoneway.useEndpointTranslation")) {
                    this.resetCatalog();
                    this.postState();
                }
            }),
        );
    }

    public resolveWebviewView(view: vscode.WebviewView): void {
        this.disposeViewListeners();
        this.view = view;
        this.updateTitle();
        // Setting options refreshes the current document before the full sidebar is loaded.
        view.webview.html = `<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="default-src 'none'">`;
        view.webview.options = {
            enableScripts: true,
            localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, "out", "webview")],
        };
        this.viewSubscriptions.push(
            view.webview.onDidReceiveMessage((message: unknown) => this.receive(message)),
            view.onDidDispose(() => {
                this.disposeViewListeners();
                this.view = undefined;
            }),
        );
        view.webview.html = renderWebviewHtml(view.webview, this.extensionUri, "sidebar");
    }

    public dispose(): void {
        this.searchId++;
        this.resetCatalog();
        this.resetEngagement();
        this.disposeViewListeners();
        this.view = undefined;
        for (const subscription of this.subscriptions) {
            subscription.dispose();
        }
    }

    private disposeViewListeners(): void {
        for (const subscription of this.viewSubscriptions) {
            subscription.dispose();
        }
        this.viewSubscriptions = [];
    }

    private updateTitle(): void {
        if (this.view) {
            const site = this.endpoint() === "leetcode.cn" ? "力扣中国" : "国际站";
            this.view.title = `${site} · 算法练习`;
        }
    }

    private postState(): void {
        const endpoint = this.endpoint();
        const problem = this.session.browsedProblem;
        const state: SidebarState = {
            endpoint,
            signedIn: this.signedIn(),
            query: this.query,
            loading: this.loading,
            error: this.error,
            problem: problem?.app === endpoint
                ? { ...problem, courseLinks: this.courseLinksBySlug.get(problem.titleSlug) ?? [] }
                : undefined,
            catalog: this.catalog,
            engagementAvailable: this.engagementAvailable(),
            likes: this.likes,
            favorites: this.favorites,
        };
        const message: SidebarMessage = { type: "state", state };
        void this.view?.webview.postMessage(message);
    }

    private async receive(message: unknown): Promise<void> {
        const action = readSidebarAction(message);
        if (!action) {
            return;
        }
        if (action.type === "ready") {
            this.postState();
        } else if (action.type === "openCatalog") {
            await this.loadCatalog();
        } else if (action.type === "browseProblem") {
            const endpoint = this.endpoint();
            if (action.app === endpoint && this.signedIn() && this.catalog?.items.some((item) => item.id === action.id)) {
                this.query = "";
                await this.loadProblem(() => this.details.loadId(endpoint, action.id));
            }
        } else if (action.type === "search") {
            await this.search(action.url);
        } else if (action.type === "openExternal") {
            await openSidebarLink(action.url);
        } else {
            const problem = this.session.browsedProblem;
            if (!problem || problem.app !== this.endpoint() || problem.app !== action.app || problem.id !== action.problemId) {
                return;
            }
            if (action.type === "copyProblemLink") {
                try {
                    await vscode.env.clipboard.writeText(problem.url);
                    void vscode.window.showInformationMessage("已复制题目链接。");
                } catch {
                    void vscode.window.showWarningMessage("未能复制题目链接。");
                }
            } else if (action.type === "shareProblem") {
                const address = action.target === "weibo"
                    ? "https://service.weibo.com/share/share.php"
                    : "https://connect.qq.com/widget/shareqq/index.html";
                const shareUrl = new URL(address);
                shareUrl.searchParams.set("url", problem.url);
                shareUrl.searchParams.set("title", problem.name);
                const opened = await Promise.resolve(vscode.env.openExternal(vscode.Uri.parse(shareUrl.toString()))).catch(() => false);
                if (!opened) {
                    void vscode.window.showWarningMessage("未能打开分享页面。");
                }
            } else if (this.engagementAvailable()) {
                if (action.type === "loadLikes" || action.type === "toggleLike") {
                    await this.updateLikes(problem, action.type === "toggleLike");
                } else if (action.type === "loadFavorites") {
                    await this.updateFavorites(problem);
                } else if (action.type === "setFavorite") {
                    await this.updateFavorites(problem, { id: action.listId, containsQuestion: action.containsQuestion });
                }
            }
        }
    }

    private endpoint(): LeetCodeApp {
        return getLeetCodeApp();
    }

    private signedIn(): boolean {
        return authManager.getStatus() === UserStatus.SignedIn && this.accountEndpoint === this.endpoint();
    }

    private engagementAvailable(): boolean {
        return this.signedIn() && this.endpoint() === "leetcode.cn";
    }

    private resetCatalog(): void {
        this.catalogVersion++;
        this.catalog = undefined;
    }

    private resetEngagement(): void {
        this.engagementVersion++;
        this.likes = undefined;
        this.favorites = undefined;
    }

    private async loadCatalog(): Promise<void> {
        if (!this.signedIn() || this.catalog?.loading || this.catalog?.items.length) {
            return;
        }
        const version = this.catalogVersion;
        const cached = problemCatalog.getAll();
        if (cached.length > 0) {
            this.catalog = { items: cached, loading: false };
            this.postState();
            void problemCatalog.refresh();
            return;
        }
        this.catalog = { items: [], loading: true };
        this.postState();
        try {
            await this.ready;
            if (version !== this.catalogVersion) { return; }
            const refreshPromise = problemCatalog.refresh();
            const diskCached = problemCatalog.getAll();
            if (diskCached.length > 0) {
                this.catalog = { items: diskCached, loading: false };
                this.postState();
                return;
            }
            await refreshPromise;
            if (version !== this.catalogVersion) { return; }
            this.catalog = { items: problemCatalog.getAll(), loading: false };
        } catch (error) {
            if (version !== this.catalogVersion) { return; }
            this.catalog = { items: [], loading: false, error: error instanceof Error ? error.message : "题库加载失败，请重试。" };
        }
        this.postState();
    }

    private search(raw: string): Promise<void> {
        this.query = raw;
        return this.loadProblem(() => this.details.loadUrl(raw));
    }

    private async loadProblem(load: () => Promise<PracticeProblem>): Promise<void> {
        const searchId = ++this.searchId;
        const user = authManager.getUser();
        this.loading = true;
        this.error = undefined;
        this.postState();
        try {
            const problem = await load();
            if (searchId === this.searchId && user === authManager.getUser()) {
                const previous = this.session.browsedProblem;
                if (!previous || previous.app !== problem.app || previous.id !== problem.id) {
                    this.resetEngagement();
                }
                this.session.browse(problem);
            }
        } catch (error) {
            if (searchId === this.searchId) {
                this.error = error instanceof Error ? error.message : "查题失败，请检查链接后重试。";
            }
        } finally {
            if (searchId === this.searchId) {
                this.loading = false;
                this.postState();
            }
        }
    }

    private async updateLikes(problem: PracticeProblem, toggle: boolean): Promise<void> {
        if (this.likes?.loading || (toggle && this.likes?.liked === undefined)) {
            return;
        }
        const version = this.engagementVersion;
        this.likes = { ...this.likes, loading: true, error: undefined };
        this.postState();
        try {
            const slug = new URL(problem.url).pathname.split("/")[2];
            if (toggle) {
                await toggleQuestionLike(problem.app, slug);
                if (version !== this.engagementVersion) { return; }
            }
            const { likes: count, liked } = await readQuestionLikes(problem.app, slug);
            if (version !== this.engagementVersion) { return; }
            this.likes = { count, liked, loading: false };
        } catch (error) {
            if (version !== this.engagementVersion) { return; }
            this.likes = { loading: false, error: error instanceof Error ? error.message : "点赞操作失败，请重试。" };
        }
        this.postState();
    }

    private async updateFavorites(problem: PracticeProblem, change?: { id: string; containsQuestion: boolean }): Promise<void> {
        const lists = this.favorites?.lists;
        if (this.favorites?.loading || (change && !lists?.some((list) => list.id === change.id && list.containsQuestion !== change.containsQuestion))) {
            return;
        }
        const version = this.engagementVersion;
        this.favorites = { lists, loading: true };
        this.postState();
        try {
            const slug = new URL(problem.url).pathname.split("/")[2];
            if (change && lists) {
                await setQuestionFavorite(problem.app, slug, change.id, change.containsQuestion);
                if (version !== this.engagementVersion) { return; }
                this.favorites = { lists: lists.map((list) => list.id === change.id ? { ...list, containsQuestion: change.containsQuestion } : list), loading: false };
                if (lists.some((list) => list.id === change.id && list.isDefaultList)) {
                    problemCatalog.setFavorite(problem.id, change.containsQuestion);
                }
            } else {
                const refreshed = await readQuestionFavorites(problem.app, slug);
                if (version !== this.engagementVersion) { return; }
                this.favorites = { lists: refreshed, loading: false };
            }
        } catch (error) {
            if (version !== this.engagementVersion) { return; }
            this.favorites = { loading: false, error: error instanceof Error ? error.message : "收藏操作失败，请重试。" };
        }
        this.postState();
    }
}
