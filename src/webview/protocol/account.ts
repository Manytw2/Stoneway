import type { AccountProfile, SubmissionCalendar } from "../../account/types";
import type { LeetCodeApp } from "../../shared";

export type AccountCalendarState = {
    year?: number;
    activeYears: number[];
    data?: SubmissionCalendar;
    loading: boolean;
    error?: string;
};

export type AccountState = {
    endpoint: LeetCodeApp;
    signedIn: boolean;
    user?: string;
    loading: boolean;
    busy?: "signInWithCookie" | "command";
    error?: string;
    profileUrl?: string;
    profile?: AccountProfile;
    profileLoading?: boolean;
    calendar?: AccountCalendarState;
};

export type AccountCommand = "signout" | "endpoint" | "sessions";

export type AccountAction =
    | { type: "ready" }
    | { type: "openLoginPage"; endpoint: LeetCodeApp }
    | { type: "signInWithCookie"; endpoint: LeetCodeApp; input: string }
    | { type: "selectCalendarYear"; year?: number }
    | { type: "command"; command: AccountCommand }
    | { type: "openExternal"; url: string };

export type AccountMessage = { type: "state"; state: AccountState };

export function readAccountAction(message: unknown): AccountAction | undefined {
    if (!message || typeof message !== "object") {
        return undefined;
    }
    const { type, command, endpoint, input, url, year } = message as Record<string, unknown>;
    switch (type) {
        case "ready":
            return { type };
        case "openLoginPage":
            return endpoint === "leetcode" || endpoint === "leetcode.cn" ? { type, endpoint } : undefined;
        case "signInWithCookie":
            return (endpoint === "leetcode" || endpoint === "leetcode.cn") && typeof input === "string"
                ? { type, endpoint, input }
                : undefined;
        case "openExternal":
            return typeof url === "string" ? { type, url } : undefined;
        case "selectCalendarYear":
            return typeof year === "number" || year === undefined ? { type, year } : undefined;
        case "command":
            return command === "signout" || command === "endpoint" || command === "sessions"
                ? { type, command }
                : undefined;
        default:
            return undefined;
    }
}
