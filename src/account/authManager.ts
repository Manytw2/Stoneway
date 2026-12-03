// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import { EventEmitter } from "events";
import * as vscode from "vscode";
import { outputChannel } from "../utils/outputChannel";
import { createLeetCodeClient, isAuthenticationError, LeetCodeClient } from "../client/httpClient";
import { UserStatus } from "../shared";
import { getLeetCodeEndpoint } from "../utils/settingUtils";
import { authStore } from "./authStore";
import { parseLoginCookies } from "./cookieParser";
import { fetchUserStatus } from "./fetchUserStatus";

const siteChangedMessage = "登录站点或会话已更改，请确认当前站点后重试。";
const expiredSessionMessage = "登录会话已过期或无效，请在当前站点重新登录后复制 Cookie / cURL。";

class AuthManager extends EventEmitter {
    private statusRequest?: { client: LeetCodeClient; result: Promise<void> };

    public getLoginStatus(): Promise<void> {
        const client = createLeetCodeClient();
        if (this.statusRequest?.client.isCurrent()) {
            return this.statusRequest.result;
        }
        const result = this.refreshStatus(client).finally(() => {
            if (this.statusRequest?.client === client) {
                this.statusRequest = undefined;
            }
        });
        this.statusRequest = { client, result };
        return result;
    }

    public async invalidateSession(): Promise<void> {
        const endpoint = getLeetCodeEndpoint();
        if (authStore.getSession(endpoint)) {
            await this.clearSession(endpoint);
        }
    }

    private async clearSession(endpoint: string): Promise<void> {
        const cleared = authStore.clearSession(endpoint);
        if (getLeetCodeEndpoint() === endpoint) {
            this.emit("statusChanged");
        }
        await cleared;
    }

    private async refreshStatus(client: LeetCodeClient): Promise<void> {
        const session = authStore.getSession(client.endpoint);
        if (!session) {
            this.emit("statusChanged");
            return;
        }
        session.userStatus = undefined;
        try {
            await this.verifySession(client);
        } catch (error) {
            if (client.isCurrent()) {
                this.emit("statusChanged");
            }
            outputChannel.appendLine(String(error));
        }
    }

    private async verifySession(client: LeetCodeClient): Promise<boolean | undefined> {
        const data = await fetchUserStatus(client);
        const session = authStore.getSession(client.endpoint);
        if (!client.isCurrent() || !session) {
            return undefined;
        }
        if (!data?.isSignedIn || !data.username?.trim()) {
            await this.invalidateSession();
            return false;
        }
        session.userStatus = data;
        this.emit("statusChanged");
        return true;
    }

    public async signInWithCookie(input: string, endpoint: string): Promise<void> {
        if (getLeetCodeEndpoint() !== endpoint) {
            throw new Error(siteChangedMessage);
        }
        const saved = authStore.setCookie(parseLoginCookies(input), endpoint);
        const client = createLeetCodeClient();
        let errorMessage = siteChangedMessage;
        try {
            await saved;
            if (client.isCurrent()) {
                const verified = await this.verifySession(client);
                if (verified && client.isCurrent()) {
                    return;
                }
                if (verified === false) {
                    errorMessage = expiredSessionMessage;
                }
            }
        } catch (error) {
            errorMessage = isAuthenticationError(error)
                ? expiredSessionMessage
                : "暂时无法验证登录，请检查网络连接后重试。";
        }
        if (authStore.getSession(endpoint)?.id === client.sessionId) {
            try {
                await this.clearSession(endpoint);
            } catch {
                throw new Error("无法更新本地登录状态，请重试。");
            }
        }
        throw new Error(getLeetCodeEndpoint() === endpoint ? errorMessage : siteChangedMessage);
    }

    public async signOut(): Promise<void> {
        await this.invalidateSession();
        vscode.window.showInformationMessage("Successfully signed out.");
    }

    public getStatus(): UserStatus {
        return authStore.getUserStatus()?.isSignedIn ? UserStatus.SignedIn : UserStatus.SignedOut;
    }

    public getUser(): string | undefined {
        return authStore.getUserStatus()?.username;
    }
}

export const authManager: AuthManager = new AuthManager();
