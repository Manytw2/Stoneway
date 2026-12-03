import * as MarkdownIt from "markdown-it";
import { createLeetCodeClient, isAuthenticationError, LeetCodeClient } from "../client/httpClient";
import type { LeetCodeApp, PracticeCase, PracticeProblem } from "../shared";
import { getLeetCodeApp, shouldUseEndpointTranslation } from "../utils/settingUtils";
import { listProblems, problemCatalog } from "./problemCatalog";

export type LeetCodeQuestion = {
    questionId: string;
    questionFrontendId: string;
    titleSlug: string;
    title: string;
    translatedTitle: string | null;
    difficulty: string;
    categoryTitle: string;
    content: string | null;
    translatedContent: string | null;
    likes: number;
    dislikes: number;
    sampleTestCase: string;
    enableRunCode: boolean;
    codeSnippets: Array<{ langSlug: string; code: string }> | null;
};

export type ProblemDetails = PracticeProblem & {
    category: string;
    likes: number;
    dislikes: number;
};

export type ProblemDetailsLoader = {
    loadUrl(url: string): Promise<ProblemDetails>;
    loadId(app: LeetCodeApp, id: string): Promise<ProblemDetails>;
};

const query = `
    query questionData($titleSlug: String!) {
        question(titleSlug: $titleSlug) {
            questionId
            questionFrontendId
            titleSlug
            title
            translatedTitle
            difficulty
            categoryTitle
            content
            translatedContent
            likes
            dislikes
            sampleTestCase
            enableRunCode
            codeSnippets { langSlug code }
        }
    }
`;

const markdown = new MarkdownIt({ html: false });
const pending = new Map<string, { client: LeetCodeClient; request: Promise<LeetCodeQuestion> }>();

export function clearProblemRequests(): void {
    pending.clear();
}

export function createProblemDetails(ready: Promise<void> = Promise.resolve()): ProblemDetailsLoader {
    async function load(
        app: LeetCodeApp,
        queryQuestion: (client: LeetCodeClient) => Promise<LeetCodeQuestion>,
    ): Promise<ProblemDetails> {
        checkProblemSite(app, getLeetCodeApp());
        await ready;
        checkProblemSite(app, getLeetCodeApp());
        const client = createLeetCodeClient();
        try {
            return describeQuestion(client, await queryQuestion(client));
        } catch (error) {
            if (isAuthenticationError(error)) {
                throw new Error("登录会话失效，请重新登录后重试。");
            }
            throw error;
        }
    }

    return {
        loadUrl: async (raw) => {
            const { app, slug } = parseLink(raw);
            return load(app, (client) => loadQuestion(client, slug));
        },
        loadId: (app, id) => load(app, (client) => loadQuestionById(client, id)),
    };
}

export function checkProblemSite(app: LeetCodeApp, currentApp: LeetCodeApp): void {
    if (currentApp !== app) {
        throw new Error(`题目来自 ${app === "leetcode.cn" ? "力扣中国站" : "LeetCode 国际站"}，请先切换到该站点，再重新查找。`);
    }
}

function parseLink(raw: string): { app: LeetCodeApp; slug: string } {
    const invalid = "请输入 leetcode.cn 或 leetcode.com 的题目链接。";
    let parsed: URL;
    try {
        parsed = new URL(raw.trim());
    } catch {
        throw new Error(invalid);
    }
    const host = parsed.hostname.replace(/^www\./, "");
    const app = host === "leetcode.cn" ? "leetcode.cn" : host === "leetcode.com" ? "leetcode" : undefined;
    const slug = /^\/problems\/([A-Za-z0-9][A-Za-z0-9-]*)(?:\/|$)/.exec(parsed.pathname)?.[1];
    if (!app || !slug || !/^https?:$/.test(parsed.protocol) || parsed.username || parsed.password || parsed.port) {
        throw new Error(invalid);
    }
    return { app, slug };
}

export function questionPath(slug: string): string {
    return `/problems/${encodeURIComponent(slug)}/description/`;
}

export function questionTitle(question: LeetCodeQuestion, translate: boolean = shouldUseEndpointTranslation()): string {
    return (translate && question.translatedTitle) || question.title;
}

export function questionDescription(question: LeetCodeQuestion, translate: boolean = shouldUseEndpointTranslation()): string | null {
    return (translate && question.translatedContent) || question.content;
}

export function describeQuestion(client: LeetCodeClient, question: LeetCodeQuestion): ProblemDetails {
    const description = questionDescription(question);
    if (!description) {
        throw new Error("力扣没有返回可用题面，请确认账号具有这道题的访问权限。");
    }
    return {
        app: client.app,
        id: question.questionFrontendId,
        titleSlug: question.titleSlug,
        name: questionTitle(question),
        difficulty: question.difficulty,
        category: question.categoryTitle,
        likes: question.likes,
        dislikes: question.dislikes,
        url: client.origin + questionPath(question.titleSlug),
        description,
        cases: readCases(description, question.sampleTestCase),
    };
}

export function loadQuestion(client: LeetCodeClient, slug: string): Promise<LeetCodeQuestion> {
    const key = `${client.endpoint}/${slug}`;
    const existing = pending.get(key);
    if (existing?.client.isCurrent() && client.isCurrent()) {
        return existing.request;
    }
    const request = client.graphql<{ question: LeetCodeQuestion | null }>(query, { titleSlug: slug }, {
        referer: questionPath(slug),
    }).then(({ question }) => {
        if (!client.isCurrent()) {
            throw new Error("力扣站点或会话已切换，请重新查找。");
        }
        if (!question || question.titleSlug !== slug) {
            throw new Error("力扣返回的题目与输入不一致，请重新查找。");
        }
        return question;
    });
    pending.set(key, { client, request });
    const clear = () => {
        if (pending.get(key)?.request === request) {
            pending.delete(key);
        }
    };
    void request.then(clear, clear);
    return request;
}

export async function loadQuestionById(client: LeetCodeClient, id: string): Promise<LeetCodeQuestion> {
    const problem = problemCatalog.getById(id) ?? (await listProblems()).find((item) => item.id === id);
    if (!client.isCurrent()) {
        throw new Error("力扣站点或会话已切换，请重新查找。");
    }
    if (!problem) {
        throw new Error(`题库中没有找到第 ${id} 题。`);
    }
    const question = await loadQuestion(client, problem.slug);
    if (question.questionFrontendId !== id) {
        throw new Error("力扣返回的题目与当前文件不一致，请重新查找。");
    }
    return question;
}

export async function resolveExecutionQuestion(client: LeetCodeClient, id: string):
    Promise<{ slug: string; questionId: string; sampleTestCase: string; enableRunCode: boolean }> {
    const { titleSlug, questionId, sampleTestCase, enableRunCode } = await loadQuestionById(client, id);
    return { slug: titleSlug, questionId, sampleTestCase, enableRunCode };
}

function readCases(description: string, sampleTestCase: string): PracticeCase[] {
    const cases: PracticeCase[] = [];
    const blocks = /<pre\b[^>]*>([\s\S]*?)<\/pre>/gi;
    for (let block = blocks.exec(description); block; block = blocks.exec(description)) {
        const text = decodeDescriptionText(block[1]);
        const sample = /(?:输入|Input)(?:[ \t]*[：:]|[ \t]*\n)\s*([\s\S]*?)\s*(?:输出|Output)(?:[ \t]*[：:]|[ \t]*\n)\s*([\s\S]*?)(?=\n\s*(?:解释|说明|Explanation|Note)\s*[：:]|$)/i.exec(text);
        if (sample?.[1].trim()) {
            cases.push({ input: argumentValues(sample[1]), output: sample[2].trim() || undefined });
        }
    }
    if (!cases.length && sampleTestCase) {
        cases.push({ input: sampleTestCase });
    }
    return cases;
}

export function decodeDescriptionText(html: string): string {
    return html
        .replace(/<br\s*\/?>|<\/(?:p|li|pre|div)>/gi, "\n")
        .replace(/<sup\b[^>]*>/gi, "^")
        .replace(/<[^>]*>/g, "")
        .replace(/&(?:#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi, (entity) => markdown.utils.unescapeAll(entity));
}

function argumentValues(input: string): string {
    const parts: string[] = [];
    let start = 0;
    let depth = 0;
    let quote = "";
    let escaped = false;
    for (let index = 0; index < input.length; index++) {
        const char = input[index];
        if (quote) {
            if (escaped) {
                escaped = false;
            } else if (char === "\\") {
                escaped = true;
            } else if (char === quote) {
                quote = "";
            }
        } else if (char === "\"" || char === "'") {
            quote = char;
        } else if ("[({".includes(char)) {
            depth++;
        } else if ("])}".includes(char)) {
            depth--;
        } else if (depth === 0 && (char === "," || char === "\n") && /^\s*[a-z_$][\w$]*\s*=/i.test(input.slice(index + 1))) {
            parts.push(input.slice(start, index));
            start = index + 1;
        }
    }
    parts.push(input.slice(start));
    return parts.map((part) => part.replace(/^\s*[a-z_$][\w$]*\s*=\s*/i, "").trim()).join("\n");
}
