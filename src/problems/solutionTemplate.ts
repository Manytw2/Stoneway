import { commentStyle } from "../execution/submissionMarkers";
import type { LeetCodeClient } from "../client/httpClient";
import { decodeDescriptionText, LeetCodeQuestion, questionDescription, questionPath, questionTitle } from "./problemDetails";

export function formatSolutionTemplate(client: LeetCodeClient, question: LeetCodeQuestion,
                                       language: string, showDescription: boolean = false, translate?: boolean): string {
    const marker = commentStyle(language);
    const code = question.codeSnippets?.find((snippet) => snippet.langSlug === language)?.code;
    if (!marker || !code?.trim()) {
        throw new Error(`力扣没有返回可用的 ${language} 模板。`);
    }

    const id = question.questionFrontendId;
    const header = [
        `@lc app=${client.app} id=${id} lang=${language}`,
        "",
        `[${id}] ${questionTitle(question, translate)}`,
    ];
    if (showDescription) {
        const description = questionDescription(question, translate);
        if (description) {
            header.push("", client.origin + questionPath(question.titleSlug), "", decodeDescriptionText(description).trim());
        }
    }

    const block = marker === "//";
    const prefix = block ? " *" : marker;
    const comment = header.join("\n").replace(/\r\n?/g, "\n").split("\n")
        .map((line) => prefix + (line ? " " + (block ? line.replace(/\*\//g, "* /") : line) : ""));
    return [
        block ? "/*" : marker,
        ...comment,
        block ? " */" : marker,
        "",
        `${marker} @lc code=start`,
        code.trimEnd(),
        `${marker} @lc code=end`,
        "",
    ].join("\n");
}
