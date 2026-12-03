// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import * as vscode from "vscode";
import { authManager } from "../account/authManager";
import { outputChannel } from "../utils/outputChannel";
import { createLeetCodeClient, LeetCodeClient } from "../client/httpClient";
import { problemCatalog } from "../problems/problemCatalog";
import { IQuickItemEx } from "../shared";
import { DialogOptions, DialogType, promptForOpenOutputChannel, promptForSignIn } from "../utils/uiUtils";

type ProgressSession = {
    id: number;
    is_active: boolean;
    name?: string;
    ac_questions: number;
    submitted_questions: number;
    total_acs: number;
    total_submitted: number;
};

type SessionAction = "create" | "delete";

async function requestSessions(
    client: LeetCodeClient,
    method: "POST" | "PUT" | "DELETE",
    data: object,
): Promise<ProgressSession[]> {
    const { sessions } = await client.request<{ sessions: ProgressSession[] }>("/session/", { method, data, requireAuth: true });
    if (!Array.isArray(sessions)) {
        throw new Error("LeetCode did not return its progress sessions.");
    }
    return sessions;
}

function countWithRate(count: number, total: number): string {
    const rate = total > 0 ? count * 100 / total : 0;
    return `${count} (${rate.toFixed(2)} %)`;
}

function sessionPick(session: ProgressSession): IQuickItemEx<ProgressSession> {
    const questions = countWithRate(session.ac_questions, session.submitted_questions);
    const submissions = countWithRate(session.total_acs, session.total_submitted);
    return {
        label: `${session.is_active ? "$(check) " : ""}${session.name || "Anonymous Session"}`,
        description: session.is_active ? "Active" : "",
        detail: `AC Questions: ${questions}, AC Submits: ${submissions}`,
        value: session,
    };
}

export async function manageSessions(): Promise<void> {
    if (!authManager.getUser()) {
        await promptForSignIn();
        return;
    }
    const client = createLeetCodeClient();
    let operation = "list";
    try {
        const sessions = (await requestSessions(client, "POST", {})).map(sessionPick);
        if (!client.isCurrent()) { return; }
        const picks: Array<IQuickItemEx<ProgressSession | SessionAction>> = [
            ...sessions,
            { label: "$(plus) Create a session", value: "create" },
            { label: "$(trashcan) Delete a session", value: "delete" },
        ];
        const choice = await vscode.window.showQuickPick(picks);
        if (!choice || !client.isCurrent()) { return; }
        if (choice.value === "create") {
            operation = "create";
            await createSession(client);
        } else if (choice.value === "delete") {
            operation = "delete";
            await deleteSession(client, sessions);
        } else if (!choice.value.is_active) {
            operation = "switch";
            const target = choice.value.id;
            const result = await requestSessions(client, "PUT", { func: "activate", target });
            if (!result.some((session) => session.id === target && session.is_active)) {
                throw new Error("LeetCode did not activate the selected session.");
            }
            if (client.isCurrent()) {
                vscode.window.showInformationMessage(`Successfully switched to session '${choice.label}'.`);
                await problemCatalog.refresh(true);
            }
        }
    } catch (error) {
        outputChannel.appendLine(String(error));
        await promptForOpenOutputChannel(`Failed to ${operation} LeetCode sessions. Please open the output channel for details.`, DialogType.error);
    }
}

async function createSession(client: LeetCodeClient): Promise<void> {
    const name = await vscode.window.showInputBox({
        prompt: "Enter the new session name.",
        validateInput: (value) => value.trim() ? undefined : "Session name must not be empty",
    });
    if (name?.trim() && client.isCurrent()) {
        await requestSessions(client, "PUT", { func: "create", name });
        if (client.isCurrent()) {
            vscode.window.showInformationMessage("New session created. Open Manage Sessions to switch to it.");
        }
    }
}

async function deleteSession(client: LeetCodeClient, picks: Array<IQuickItemEx<ProgressSession>>): Promise<void> {
    const choice = await vscode.window.showQuickPick(picks, { placeHolder: "Please select the session you want to delete" });
    if (!choice || !client.isCurrent()) { return; }
    if (choice.value.is_active) {
        vscode.window.showInformationMessage("Cannot delete an active session.");
        return;
    }
    const confirmation = await vscode.window.showWarningMessage(
        `This operation cannot be reverted. Are you sure to delete the session: ${choice.label}?`,
        DialogOptions.yes,
        DialogOptions.no,
    );
    if (confirmation !== DialogOptions.yes) { return; }
    const confirm = await vscode.window.showInputBox({
        prompt: "Enter 'yes' to confirm deleting the session",
        validateInput: (value) => value === "yes" ? undefined : "Enter 'yes' to confirm",
    });
    if (confirm === "yes" && client.isCurrent()) {
        await requestSessions(client, "DELETE", { target: choice.value.id });
        if (client.isCurrent()) {
            vscode.window.showInformationMessage("The session has been successfully deleted.");
        }
    }
}
