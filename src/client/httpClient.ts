import axios, { isAxiosError } from "axios";
import { authManager } from "../account/authManager";
import { authStore } from "../account/authStore";
import { Endpoint, LeetCodeApp } from "../shared";
import { getLeetCodeEndpoint } from "../utils/settingUtils";

type GraphQLOptions = {
    referer?: string;
    requireAuth?: boolean;
    anonymous?: boolean;
    path?: string;
    allowPartialData?: boolean;
};

type RequestOptions = Pick<GraphQLOptions, "referer" | "requireAuth" | "anonymous"> & {
    method?: "GET" | "POST" | "PUT" | "DELETE";
    data?: unknown;
};

type GraphQLResponse<T> = {
    data?: T;
    errors?: Array<{ message?: string; extensions?: { code?: string } }>;
};

const authenticationErrorName = "LeetCodeAuthenticationError";
const transportOptions = { timeout: 30000, maxRedirects: 0 };

function authenticationError(message: string): Error {
    const error = new Error(message);
    error.name = authenticationErrorName;
    return error;
}

export function isAuthenticationError(error: unknown): boolean {
    return error instanceof Error && error.name === authenticationErrorName;
}

export class LeetCodeClient {
    public readonly endpoint = getLeetCodeEndpoint();
    public readonly app: LeetCodeApp = this.endpoint === Endpoint.LeetCodeCN ? "leetcode.cn" : "leetcode";
    public readonly origin = this.app === "leetcode.cn" ? "https://leetcode.cn" : "https://leetcode.com";
    public readonly sessionId = authStore.getSession(this.endpoint)?.id;

    public isCurrent(): boolean {
        return this.endpoint === getLeetCodeEndpoint() && this.sessionId === authStore.getSession(this.endpoint)?.id;
    }

    public async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
        if (!this.isCurrent()) {
            throw new Error("The LeetCode site or session changed.");
        }
        const cookie = options.anonymous ? undefined : authStore.getSession(this.endpoint)?.cookie;
        if (options.requireAuth && !cookie) {
            throw authenticationError("Please sign in to LeetCode.");
        }
        const url = new URL(path, this.origin);
        if (url.origin !== this.origin) {
            throw new Error("Invalid LeetCode request URL.");
        }
        const csrf = cookie?.match(/(?:^|;\s*)csrftoken=([^;]+)/)?.[1].trim();
        const response = await axios<T>(url.href, {
            method: options.method ?? "GET",
            data: options.data,
            headers: {
                "Accept": "application/json",
                "Content-Type": "application/json",
                "Origin": this.origin,
                "Referer": new URL(options.referer ?? "/", this.origin).href,
                "X-Requested-With": "XMLHttpRequest",
                ...(cookie ? { Cookie: cookie } : {}),
                ...(csrf ? { "X-CSRFToken": csrf } : {}),
            },
            ...transportOptions,
            responseType: "json",
        }).catch(async (error) => {
            const status = isAxiosError(error) ? error.response?.status : undefined;
            if (status === 401 || status === 403 || (status === 302 && path === "/session/")) {
                throw await this.authenticationError(Boolean(cookie));
            }
            // Axios errors contain request headers, including the session cookie.
            throw new Error(status ? `LeetCode request failed (HTTP ${status}).` : "Unable to connect to LeetCode.");
        });
        if (!response.data || typeof response.data !== "object") {
            throw new Error("LeetCode did not return JSON data.");
        }
        return response.data;
    }

    public async graphql<T>(query: string, variables: Record<string, unknown> = {}, options: GraphQLOptions = {}): Promise<T> {
        const path = options.path ?? (this.endpoint === Endpoint.LeetCodeCN ? "/graphql/" : "/graphql");
        const response = await this.request<GraphQLResponse<T>>(path, { ...options, method: "POST", data: { query, variables } });
        if (response.errors?.some((error) => error.extensions?.code === "UNAUTHENTICATED")) {
            throw await this.authenticationError(!options.anonymous && Boolean(this.sessionId));
        }
        if (!response.data || (response.errors?.length && !options.allowPartialData)) {
            throw new Error(response.errors?.[0]?.message ?? "LeetCode did not return GraphQL data.");
        }
        return response.data;
    }

    private async authenticationError(authenticated: boolean): Promise<Error> {
        const current = authStore.getSession()?.id;
        if (this.endpoint !== getLeetCodeEndpoint() || (current && this.sessionId !== current)) {
            return new Error("The LeetCode site or session changed.");
        }
        if (authenticated && this.isCurrent()) {
            await authManager.invalidateSession();
        }
        return authenticationError("The LeetCode session has expired. Please sign in again.");
    }
}

export function createLeetCodeClient(): LeetCodeClient {
    return new LeetCodeClient();
}

export async function postLeetCodeAnalytics(data: string, timeZone: string): Promise<void> {
    const origin = process.env.NODE_ENV === "production" ? "https://analysis.leetcode.cn" : "https://analysis.lingkou.xyz";
    await axios.post(`${origin}/i/event`, `dataList=${encodeURIComponent(data)}`, {
        ...transportOptions,
        headers: { "Content-Type": "application/x-www-form-urlencoded", "x-timezone": timeZone },
    });
}
