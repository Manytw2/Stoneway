import { leetCodeHeaderPattern, readLeetCodeHeader } from "../execution/leetcodeHeader";
import { extractSubmission, javaCommentOrLiteral } from "../execution/submissionMarkers";
import type { PracticeProblem } from "../shared";
import { checkSubmissionRange, findSubmissionRanges, isValidJavaSource } from "./submissionRange";

type SourceRange = { start: number; end: number };
export type AnnotationEdit = SourceRange & { text: string };
export type AnnotationScenario = "empty" | "code" | "complete" | "unsupported";
export type AnnotationChoice = {
    edits: AnnotationEdit[];
    range?: SourceRange;
    entry?: string;
    empty?: boolean;
    unverifiedImports?: string[];
    preservesRange?: true;
};

type AnnotationPlan = { choices: AnnotationChoice[]; reason?: string };
type Marker = SourceRange & { kind: string };

const startMarker = "// @lc code=start";
const endMarker = "// @lc code=end";
const headerPattern = new RegExp(leetCodeHeaderPattern.source, "g");
const managedHeaderPattern = /^\/\*\r?\n \* @lc app=\S+ id=\S+ lang=\S+\r?\n \*\r?\n \* \[[^\r\n]*\] [^\r\n]*\r?\n \* 难度：[^\r\n]*\r?\n \* https:\/\/leetcode\.(?:cn|com)\/problems\/[^\r\n]*\r?\n \*\//;

function associationsIn(text: string): SourceRange[] {
    const associations: SourceRange[] = [];
    text.replace(javaCommentOrLiteral, (token, offset: number) => {
        if (token.startsWith("/")) {
            token.replace(headerPattern, (header, _app, _id, _lang, index: number) => {
                associations.push({ start: offset + index, end: offset + index + header.length });
                return header;
            });
        }
        return token;
    });
    return associations;
}

export function annotationHeader(text: string): ReturnType<typeof readLeetCodeHeader> {
    const association = associationsIn(text)[0];
    return association && readLeetCodeHeader(text.slice(association.start, association.end));
}

function hasJavaCode(text: string): boolean {
    return !!text.replace(javaCommentOrLiteral, (token) => token.startsWith("/") ? "" : token).trim();
}

function markersIn(text: string): Marker[] {
    const markers: Marker[] = [];
    text.replace(javaCommentOrLiteral, (token, offset: number) => {
        const marker = /^\/\/\s*@lc code=(start|end)[\t ]*$/.exec(token);
        const start = text.lastIndexOf("\n", offset - 1) + 1;
        if (marker && !text.slice(start, offset).trim()) {
            const newline = text.indexOf("\n", offset + token.length);
            markers.push({ start: Math.max(start, text.startsWith("\uFEFF") ? 1 : 0),
                end: newline < 0 ? text.length : newline + 1, kind: marker[1] });
        }
        return token;
    });
    return markers;
}

function maskMarkers(text: string, markers: readonly Marker[]): string {
    return applyAnnotationEdits(text, markers
        .slice()
        .sort((a, b) => a.start - b.start)
        .map(({ start, end }) => ({ start, end, text: text.slice(start, end).replace(/[^\r\n]/g, " ") })));
}

function removeAssociationEdit(text: string, association: SourceRange): AnnotationEdit {
    const bom = text.startsWith("\uFEFF") ? 1 : 0;
    const lineStart = Math.max(bom, text.lastIndexOf("\n", association.start - 1) + 1);
    const newline = text.indexOf("\n", association.end);
    const lineEnd = newline < 0 ? text.length : newline + 1;
    const lineContent = text.slice(lineStart, newline < 0 ? text.length : newline).replace(/\r$/, "");
    const before = text.slice(lineStart, association.start).trim();
    const after = lineContent.slice(association.end - lineStart).trim();
    if (/^\/\/\s*$/.test(before) && !after) {
        return { start: lineStart, end: lineEnd, text: "" };
    }
    if (/^\/\*\*?\s*$/.test(before) && /^\*\/$/.test(after)) {
        return { start: lineStart, end: lineEnd, text: "" };
    }
    return { ...association, text: "" };
}

function metadataEdits(text: string, problem: PracticeProblem, eol: string, association?: SourceRange): AnnotationEdit[] {
    const line = (value: string) => value.replace(/[\r\n]/g, " ").replace(/\*\//g, "* /");
    const header = `@lc app=${problem.app} id=${problem.id} lang=java`;
    const metadata = ["/*", ` * ${header}`, " *", ` * [${line(problem.id)}] ${line(problem.name)}`,
        ` * 难度：${line(problem.difficulty)}`, ` * ${line(problem.url)}`, " */"].join(eol);
    const bom = text.startsWith("\uFEFF") ? 1 : 0;
    const managed = managedHeaderPattern.exec(text.slice(bom));
    if (managed) { return managed[0] === metadata ? [] : [{ start: bom, end: bom + managed[0].length, text: metadata }]; }
    const edits: AnnotationEdit[] = [{ start: bom, end: bom, text: metadata + eol }];
    if (association) {
        edits.push(removeAssociationEdit(text, association));
    }
    return edits;
}

function mergeEdits(edits: AnnotationEdit[]): AnnotationEdit[] {
    const merged: AnnotationEdit[] = [];
    for (const edit of edits.sort((a, b) => a.start - b.start || a.end - b.end)) {
        const previous = merged[merged.length - 1];
        if (previous && previous.end >= edit.start) {
            previous.end = Math.max(previous.end, edit.end);
            previous.text += edit.text;
        } else {
            merged.push({ ...edit });
        }
    }
    return merged;
}

export function applyAnnotationEdits(source: string, edits: readonly AnnotationEdit[]): string {
    return edits.reduceRight((text, edit) => text.slice(0, edit.start) + edit.text + text.slice(edit.end), source);
}

function codeLines(text: string): string {
    return text.split(/\r\n|\n|\r/).filter((line) => line.trim()).join("\n");
}

export function annotationScenario(text: string): AnnotationScenario {
    const associations = associationsIn(text);
    if (associations.length > 1) { return "unsupported"; }
    if (associations.length === 1) {
        const bound = readLeetCodeHeader(text.slice(associations[0].start, associations[0].end));
        if (!bound || bound.lang !== "java") { return "unsupported"; }
    }
    if (!hasJavaCode(text)) {
        return "empty";
    }
    const markers = markersIn(text);
    const masked = maskMarkers(text, markers);
    if (!isValidJavaSource(masked)) {
        return "unsupported";
    }
    const bom = text.startsWith("\uFEFF") ? 1 : 0;
    const hasManagedHeader = managedHeaderPattern.test(text.slice(bom));
    const hasValidRange = markers.length === 2 && markers[0].kind === "start" && markers[1].kind === "end"
        && !!extractSubmission(text)?.trim();
    return hasManagedHeader && hasValidRange ? "complete" : "code";
}

export function planAnnotation(text: string, problem: PracticeProblem, official?: string): AnnotationPlan {
    const associations = associationsIn(text);
    if (associations.length > 1) {
        return { choices: [], reason: "文件包含多条 @lc 题目关联，请先确认这份文件对应的题目。" };
    }
    if (!official) {
        return { choices: [], reason: "尚未获取官方 Java 模板，无法确认这道题的入口和提交范围。" };
    }
    const eol = text.includes("\r\n") ? "\r\n" : "\n";
    const markers = markersIn(text);
    const header = metadataEdits(text, problem, eol, associations[0]);
    const masked = maskMarkers(text, markers);
    const remove = markers.map(({ start, end }) => ({ start, end, text: "" }));
    const template = (extractSubmission(official) ?? official).trim();

    if (!hasJavaCode(text)) {
        const block = `${startMarker}${eol}${template}${eol}${endMarker}`;
        const offset = text.length;
        const gap = offset && !text.endsWith("\n") ? eol : "";
        const edits = mergeEdits([...header, ...remove, { start: offset, end: offset, text: gap + block + eol }]);
        const result = extractSubmission(applyAnnotationEdits(text, edits));
        if (result !== undefined && codeLines(result) === codeLines(template)) {
            return { choices: [{ edits, empty: true }] };
        }
        return { choices: [], reason: "文件中的其他标记文本会改变提交范围，请先调整这些位置。" };
    }

    const oldRange = markers.length === 2 && markers[0].kind === "start" && markers[1].kind === "end" ? {
        start: markers[0].end,
        end: Math.max(markers[0].end, markers[1].start - eol.length),
    } : undefined;
    const existing = extractSubmission(text);
    if (oldRange && existing !== undefined && codeLines(existing) === codeLines(masked.slice(oldRange.start, oldRange.end))) {
        const result = checkSubmissionRange(masked, template, oldRange, problem.app);
        if (result.entry) {
            return { choices: [{ edits: mergeEdits(header), range: oldRange, entry: result.entry,
                unverifiedImports: result.unverifiedImports, preservesRange: true }] };
        }
    }
    const { ranges, reason } = findSubmissionRanges(masked, template, problem.app);
    const choices: AnnotationChoice[] = [];
    for (const range of ranges) {
        const start = Math.max(range.start, text.startsWith("\uFEFF") ? 1 : 0);
        const edits = mergeEdits([...header, ...remove,
            { start, end: start, text: startMarker + eol },
            { start: range.end, end: range.end, text: eol + endMarker }]);
        const code = extractSubmission(applyAnnotationEdits(text, edits));
        if (code !== undefined && codeLines(code) === codeLines(masked.slice(range.start, range.end))) {
            choices.push({ edits, range, entry: range.entry, unverifiedImports: range.unverifiedImports });
        }
    }
    return choices.length ? { choices } : { choices, reason: reason ?? "现有标记文本影响了代码截取，无法生成提交范围。" };
}
