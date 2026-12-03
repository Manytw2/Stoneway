// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import { createHash } from "crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "fs";
import { join } from "path";
import { EventEmitter } from "vscode";
import { authStore } from "../account/authStore";
import { outputChannel } from "../utils/outputChannel";
import { LeetCodeClient, createLeetCodeClient } from "../client/httpClient";
import { Endpoint, IProblem, LeetCodeApp, ProblemState, SortingStrategy } from "../shared";
import * as settingUtils from "../utils/settingUtils";
import { DialogType, promptForOpenOutputChannel } from "../utils/uiUtils";

const companies: Record<string, string[]> = JSON.parse(readFileSync(join(__dirname, "../../../resources/data/leetcode-companies.json"), "utf8"));
const byId = new Intl.Collator("en", { numeric: true });
const catalogCacheVersion = 1;

const translationQuery = `
    query getQuestionTranslation {
        translations: allAppliedQuestionTranslations {
            questionId
            title
        }
    }
`;

type ProblemsApiResponse = {
    stat_status_pairs?: Array<{
        stat: {
            question_id: number;
            frontend_question_id: string | number;
            question__title: string;
            question__title_slug: string;
            question__hide?: boolean;
            total_acs?: number;
            total_submitted?: number;
        };
        status: "ac" | "notac" | null;
        difficulty?: { level?: number };
        paid_only?: boolean;
        is_favor?: boolean;
    }>;
};

type TagsApiResponse = {
    topics?: Array<{
        slug?: string;
        questions?: number[];
    }>;
};

type TranslationResponse = {
    translations?: Array<{
        questionId: string;
        title: string | null;
    }>;
};

type CatalogProblem = IProblem & {
    translatedTitle: string | null;
};

type CatalogEntry = {
    client: LeetCodeClient;
    problems?: Map<string, CatalogProblem>;
    pending?: Promise<void>;
    changedFavorites: Map<string, boolean>;
};

function difficultyLabel(level?: number): string {
    switch (level) {
        case 1:
            return "Easy";
        case 2:
            return "Medium";
        case 3:
            return "Hard";
        default:
            return "Unknown";
    }
}

function buildTagsMap(response?: TagsApiResponse): Map<string, string[]> {
    const map = new Map<string, string[]>();
    for (const topic of response?.topics ?? []) {
        if (!topic.slug || !Array.isArray(topic.questions)) {
            continue;
        }
        for (const questionId of topic.questions) {
            const key = String(questionId);
            const list = map.get(key);
            if (list) {
                list.push(topic.slug);
            } else {
                map.set(key, [topic.slug]);
            }
        }
    }
    return map;
}

function toProblem(
    pair: NonNullable<ProblemsApiResponse["stat_status_pairs"]>[number],
    app: LeetCodeApp,
    tagsByQuestionId: Map<string, string[]>,
    translationsByQuestionId: Map<string, string>,
): CatalogProblem {
    const questionId = String(pair.stat.question_id);
    const totalAcs = pair.stat.total_acs ?? 0;
    const totalSubmitted = pair.stat.total_submitted ?? 0;
    const passRate = totalSubmitted ? totalAcs * 100 / totalSubmitted : 0;

    return {
        app,
        id: String(pair.stat.frontend_question_id),
        questionId,
        slug: pair.stat.question__title_slug,
        name: pair.stat.question__title,
        translatedTitle: translationsByQuestionId.get(questionId) ?? null,
        difficulty: difficultyLabel(pair.difficulty?.level),
        locked: Boolean(pair.paid_only),
        isFavorite: Boolean(pair.is_favor),
        state: pair.status === "ac" ? ProblemState.AC : pair.status === "notac" ? ProblemState.NotAC : ProblemState.Unknown,
        passRate: `${passRate.toFixed(2)} %`,
        companies: companies[questionId] ?? ["Unknown"],
        tags: tagsByQuestionId.get(questionId) ?? [],
    };
}

function displayProblem({ translatedTitle, ...problem }: CatalogProblem, translated: boolean): IProblem {
    return { ...problem, name: translated && translatedTitle ? translatedTitle : problem.name };
}

class ProblemCatalog {
    private readonly entries = new Map<string, CatalogEntry>();
    private readonly changed = new EventEmitter<void>();
    private activeKey?: string;
    private cacheDir?: string;
    public readonly onDidChange = this.changed.event;

    public initialize(cacheDir: string): void {
        this.cacheDir = cacheDir;
    }

    public refresh(force = false): Promise<void> {
        const client = createLeetCodeClient();
        const key = this.cacheKey(client.endpoint);
        const keyChanged = this.activeKey !== key;
        this.activeKey = key;
        if (!key) {
            this.changed.fire();
            return Promise.resolve();
        }

        const previous = this.currentEntry(key);
        if (!force && !keyChanged && previous) {
            if (previous.pending) {
                return previous.pending;
            }
            this.changed.fire();
            return Promise.resolve();
        }

        const cachedProblems = !force && !previous?.problems ? this.readDiskCache(key) : undefined;
        const entry: CatalogEntry = { client, problems: previous?.problems ?? cachedProblems, changedFavorites: new Map() };
        this.entries.set(key, entry);
        if (cachedProblems) {
            this.changed.fire();
        }
        const problemsRequest = client.request<ProblemsApiResponse>("/api/problems/all/", { referer: "/problemset/", requireAuth: true });
        const tagsRequest = client.request<TagsApiResponse>("/problems/api/tags/", { referer: "/problemset/", requireAuth: true }).catch(() => undefined);
        const translationsRequest = client.endpoint === Endpoint.LeetCodeCN
            ? client.graphql<TranslationResponse>(translationQuery, {}, { referer: "/problemset/", requireAuth: true }).catch(() => undefined)
            : Promise.resolve(undefined);

        entry.pending = Promise.all([problemsRequest, tagsRequest, translationsRequest])
            .then(([problemsResponse, tagsResponse, translationsResponse]) => {
                if (!client.isCurrent() || this.activeKey !== key || this.entries.get(key) !== entry) {
                    return;
                }
                const pairs = problemsResponse.stat_status_pairs;
                if (!Array.isArray(pairs)) {
                    throw new Error("LeetCode did not return problem list data.");
                }
                const tagsByQuestionId = buildTagsMap(tagsResponse);
                const translationsByQuestionId = new Map<string, string>();
                for (const item of translationsResponse?.translations ?? []) {
                    if (item.title) {
                        translationsByQuestionId.set(String(item.questionId), item.title);
                    }
                }
                const problems = pairs
                    .filter((pair) => !pair.stat.question__hide)
                    .map((pair) => toProblem(pair, client.app, tagsByQuestionId, translationsByQuestionId))
                    .sort((a, b) => byId.compare(a.id, b.id));
                for (const problem of problems) {
                    problem.isFavorite = entry.changedFavorites.get(problem.id) ?? problem.isFavorite;
                }
                entry.problems = new Map(problems.map((problem) => [problem.id, problem]));
                this.writeDiskCache(key, problems);
                this.changed.fire();
            }).catch(async (error) => {
                if (client.isCurrent() && this.activeKey === key && this.entries.get(key) === entry) {
                    outputChannel.appendLine(String(error));
                    await promptForOpenOutputChannel("Failed to list problems. Please open the output channel for details.", DialogType.error);
                }
            }).finally(() => {
                entry.pending = undefined;
                entry.changedFavorites.clear();
                if (!entry.problems && this.entries.get(key) === entry) {
                    this.entries.delete(key);
                }
            });
        return entry.pending;
    }

    public async list(): Promise<IProblem[]> {
        const client = createLeetCodeClient();
        if (!this.currentEntry()?.problems) {
            await this.refresh();
        }
        return client.isCurrent() ? this.readProblems() : [];
    }

    public getAll(): IProblem[] {
        const problems = this.readProblems();
        const visible = settingUtils.shouldHideSolvedProblem() ? problems.filter((problem) => problem.state !== ProblemState.AC) : problems;
        switch (settingUtils.getSortingStrategy()) {
            case SortingStrategy.AcceptanceRateAsc:
                return visible.sort((a, b) => parseFloat(a.passRate) - parseFloat(b.passRate));
            case SortingStrategy.AcceptanceRateDesc:
                return visible.sort((a, b) => parseFloat(b.passRate) - parseFloat(a.passRate));
            default:
                return visible;
        }
    }

    public getById(id: string): IProblem | undefined {
        const problem = this.currentEntry()?.problems?.get(id);
        return problem && displayProblem(problem, this.shouldTranslate());
    }

    public setFavorite(id: string, starred: boolean): void {
        const key = this.cacheKey(settingUtils.getLeetCodeEndpoint());
        const entry = this.currentEntry(key);
        if (entry?.pending) {
            entry.changedFavorites.set(id, starred);
        }
        const problem = entry?.problems?.get(id);
        if (problem) {
            problem.isFavorite = starred;
            if (key && entry?.problems) {
                this.writeDiskCache(key, Array.from(entry.problems.values()));
            }
            this.changed.fire();
        }
    }

    public clear(): void {
        this.entries.clear();
        this.activeKey = undefined;
        if (this.cacheDir) {
            try {
                rmSync(this.cacheDir, { recursive: true, force: true });
            } catch {
                // Ignore cleanup failure for local cache directory.
            }
        }
        this.changed.fire();
    }

    public dispose(): void {
        this.entries.clear();
        this.changed.dispose();
    }

    private diskCachePath(key: string): string | undefined {
        if (!this.cacheDir) {
            return undefined;
        }
        return join(this.cacheDir, `${createHash("sha256").update(key).digest("hex").slice(0, 16)}.json`);
    }

    private readDiskCache(key: string): Map<string, CatalogProblem> | undefined {
        const filePath = this.diskCachePath(key);
        if (!filePath) {
            return undefined;
        }
        try {
            const parsed = JSON.parse(readFileSync(filePath, "utf8")) as { version?: number; problems?: CatalogProblem[] };
            if (parsed?.version !== catalogCacheVersion || !Array.isArray(parsed.problems)) {
                return undefined;
            }
            return new Map(parsed.problems.map((problem) => [problem.id, problem]));
        } catch {
            return undefined;
        }
    }

    private writeDiskCache(key: string, problems: CatalogProblem[]): void {
        const filePath = this.diskCachePath(key);
        if (!filePath || !this.cacheDir) {
            return;
        }
        try {
            mkdirSync(this.cacheDir, { recursive: true });
            writeFileSync(filePath, JSON.stringify({ version: catalogCacheVersion, problems }), "utf8");
        } catch {
            // Ignore local cache persistence errors.
        }
    }

    private readProblems(): IProblem[] {
        const translated = this.shouldTranslate();
        return Array.from(this.currentEntry()?.problems?.values() ?? [], (problem) => displayProblem(problem, translated));
    }

    private shouldTranslate(): boolean {
        return settingUtils.getLeetCodeEndpoint() === Endpoint.LeetCodeCN && settingUtils.shouldUseEndpointTranslation();
    }

    private currentEntry(key = this.cacheKey(settingUtils.getLeetCodeEndpoint())): CatalogEntry | undefined {
        const entry = key ? this.entries.get(key) : undefined;
        return entry?.client.isCurrent() ? entry : undefined;
    }

    private cacheKey(endpoint: string): string | undefined {
        const status = authStore.getUserStatus();
        return status?.isSignedIn ? JSON.stringify([endpoint, status.username]) : undefined;
    }
}

export const problemCatalog = new ProblemCatalog();

export function listProblems(): Promise<IProblem[]> {
    return problemCatalog.list();
}
