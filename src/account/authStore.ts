import type * as vscode from "vscode";
import { Endpoint } from "../shared";
import { getLeetCodeEndpoint } from "../utils/settingUtils";

const cookieKey = "stoneway.cookie";
const legacyCookieKey = "leetcode-cookie";

export type UserDataType = {
    isSignedIn: boolean;
    isPremium: boolean;
    username: string;
    avatar: string;
    isVerified?: boolean;
};

type AuthSession = {
    readonly id: symbol;
    readonly cookie: string;
    userStatus?: UserDataType;
};

class AuthStore {
    private state: vscode.Memento;
    private readonly sessions = new Map<string, AuthSession>();

    public async initialize(context: vscode.ExtensionContext): Promise<void> {
        this.state = context.globalState;
        this.sessions.clear();
        for (const endpoint of Object.values(Endpoint)) {
            const key = `${cookieKey}:${endpoint}`;
            const legacyKey = `${legacyCookieKey}:${endpoint}`;
            let cookie = this.state.get<string>(key);
            const legacyEndpointCookie = this.state.get<string>(legacyKey);
            if (legacyEndpointCookie) {
                if (!cookie) {
                    await this.state.update(key, legacyEndpointCookie);
                    cookie = legacyEndpointCookie;
                }
                await this.state.update(legacyKey, undefined);
            }
            if (cookie) {
                this.sessions.set(endpoint, { id: Symbol(), cookie });
            }
        }

        const legacyCookie = this.state.get<string>(legacyCookieKey);
        if (legacyCookie) {
            const endpoint = getLeetCodeEndpoint();
            if (!this.sessions.has(endpoint)) {
                await this.setCookie(legacyCookie, endpoint);
            }
            await this.state.update(legacyCookieKey, undefined);
            await this.state.update("leetcode-user-status", undefined);
        }
    }

    public setCookie(cookie: string, endpoint: string): Thenable<void> {
        this.sessions.set(endpoint, { id: Symbol(), cookie });
        return this.state.update(`${cookieKey}:${endpoint}`, cookie);
    }

    public getSession(endpoint = getLeetCodeEndpoint()): AuthSession | undefined {
        return this.sessions.get(endpoint);
    }

    public getUserStatus(): UserDataType | undefined {
        return this.getSession()?.userStatus;
    }

    public clearSession(endpoint: string): Thenable<void> {
        this.sessions.delete(endpoint);
        return this.state.update(`${cookieKey}:${endpoint}`, undefined);
    }
}

export const authStore = new AuthStore();
