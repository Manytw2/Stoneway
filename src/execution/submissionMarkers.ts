const lineBreak = /\r\n|\n|\r/;
const markerLine = /^(\/\/|#|--)[\t ]*@lc code=(start|end)[\t ]*$/;

// Keep comments and literals distinct so marker-like text inside either can be ignored.
export const javaCommentOrLiteral = /\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)|"""(?:\\[\s\S]|(?!""")[\s\S])*(?:"""|$)|"(?:\\[^\r\n]|[^"\\\r\n])*"|'(?:\\[^\r\n]|[^'\\\r\n])*'/g;

function firstMarkerLines(lines: string[]): { start: number; end: number } {
    // Match the first raw lines before checking whether they are valid marker comments.
    return {
        start: lines.findIndex((line) => line.includes("@lc code=start")),
        end: lines.findIndex((line) => line.includes("@lc code=end")),
    };
}

export function extractSubmission(text: string): string | undefined {
    const lines = text.split(lineBreak);
    const { start, end } = firstMarkerLines(lines);
    return start >= 0 && start < end ? lines.slice(start + 1, end).join("\n") : undefined;
}

export function commentStyle(languageId: string): string | undefined {
    if (/^(?:bash|sh|shellscript|python3?|ruby)$/.test(languageId)) { return "#"; }
    if (/^(?:mysql|sql)$/.test(languageId)) { return "--"; }
    if (/^(?:c|cpp|csharp|cs|go|golang|java|javascript|javascriptreact|kotlin|php|rust|scala|swift|typescript|typescriptreact)$/.test(languageId)) {
        return "//";
    }
    return undefined;
}

export type SubmissionRangeIssue = "missing" | "invalid" | "empty";

export function inspectSubmissionRange(text: string, languageId: string): { endLine: number } | { issue: SubmissionRangeIssue } {
    const lines = text.split(lineBreak);
    const { start, end } = firstMarkerLines(lines);
    if (start < 0 && end < 0) { return { issue: "missing" }; }
    if (start < 0 || end <= start) { return { issue: "invalid" }; }

    const style = commentStyle(languageId);
    const java = languageId === "java";
    const javaLines = java ? text.replace(javaCommentOrLiteral, (token) =>
        token.startsWith("//") ? token : token.replace(/[^\r\n]/g, " ")).split(lineBreak) : undefined;
    const markers: Array<{ line: number; style: string; kind: string }> = [];
    for (let line = 0; line < lines.length; line++) {
        const marker = markerLine.exec(lines[line].trim());
        if (marker && (!style || marker[1] === style) && (!javaLines || markerLine.test(javaLines[line].trim()))) {
            markers.push({ line, style: marker[1], kind: marker[2] });
        }
    }
    if (markers.length !== 2 || markers[0].line !== start || markers[1].line !== end
        || markers[0].kind !== "start" || markers[1].kind !== "end" || markers[0].style !== markers[1].style) {
        return { issue: "invalid" };
    }

    const body = lines.slice(start + 1, end);
    const hasCode = java
        ? !!body.join("\n").replace(javaCommentOrLiteral, (token) => token.startsWith("/") ? "" : token).trim()
        : body.some((line) => {
            const content = line.trim();
            return content.length > 0 && !content.startsWith(markers[0].style);
        });
    return hasCode ? { endLine: end } : { issue: "empty" };
}
