import type { IProblem, LeetCodeApp, PracticeProblem } from "../../shared";

export type CourseLink = {
    classId: string;
    classTitle: string;
    bvid: string;
    startSec: number;
    chapterTitle: string;
    codePath: string;
};

export type SidebarState = {
    endpoint: LeetCodeApp;
    signedIn: boolean;
    query: string;
    loading: boolean;
    error?: string;
    problem?: PracticeProblem & { courseLinks: CourseLink[] };
    catalog?: { items: IProblem[]; loading: boolean; error?: string };
    engagementAvailable?: boolean;
    likes?: { count?: number; liked?: boolean; loading: boolean; error?: string };
    favorites?: {
        lists?: Array<{ id: string; name: string; containsQuestion: boolean; isDefaultList: boolean }>;
        loading: boolean;
        error?: string;
    };
};

export type SidebarAction =
    | { type: "ready" }
    | { type: "openCatalog" }
    | { type: "browseProblem"; id: string; app: LeetCodeApp }
    | { type: "search"; url: string }
    | { type: "loadLikes" | "toggleLike" | "loadFavorites" | "copyProblemLink"; app: LeetCodeApp; problemId: string }
    | { type: "shareProblem"; app: LeetCodeApp; problemId: string; target: "weibo" | "qq" }
    | { type: "setFavorite"; app: LeetCodeApp; problemId: string; listId: string; containsQuestion: boolean }
    | { type: "openExternal"; url: string };

export type SidebarMessage = { type: "state"; state: SidebarState };

export function readSidebarAction(message: unknown): SidebarAction | undefined {
    if (!message || typeof message !== "object") {
        return undefined;
    }
    const { type, url, app, id, problemId, listId, containsQuestion, target } = message as Record<string, unknown>;
    if (type === "ready" || type === "openCatalog") {
        return { type };
    }
    if (type === "search" || type === "openExternal") {
        return typeof url === "string" ? { type, url } : undefined;
    }
    if (app !== "leetcode" && app !== "leetcode.cn") {
        return undefined;
    }
    if (type === "browseProblem") {
        return typeof id === "string" ? { type, app, id } : undefined;
    }
    if (typeof problemId !== "string") {
        return undefined;
    }
    switch (type) {
        case "loadLikes":
        case "toggleLike":
        case "loadFavorites":
        case "copyProblemLink":
            return { type, app, problemId };
        case "shareProblem":
            return target === "weibo" || target === "qq" ? { type, app, problemId, target } : undefined;
        case "setFavorite":
            return typeof listId === "string" && typeof containsQuestion === "boolean"
                ? { type, app, problemId, listId, containsQuestion }
                : undefined;
        default:
            return undefined;
    }
}
