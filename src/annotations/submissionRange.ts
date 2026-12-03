import type { LeetCodeApp } from "../shared";

type Range = { start: number; end: number };
type Token = Range & { value: string; close?: number };
type EntryRange = Range & { entry: string; unverifiedImports?: string[] };
type Import = Range & { name?: string; statement: string; judgeProvided: boolean };
type RangeCheck = { entry?: string; reason?: string; unverifiedImports?: string[] };
type JavaMember = Range & {
    kind: "method" | "field" | "type";
    names: string[];
    signature?: string;
    tokenStart: number;
    tokenEnd: number;
};
type JavaType = Range & {
    name: string;
    kind: string;
    modifiers: string[];
    header: number;
    body: number;
    close: number;
    methods: string[];
    constructors: string[];
    memberNames: string[];
    members: JavaMember[];
    children: JavaType[];
    owner?: JavaType;
};
type JavaSource = { tokens: Token[]; types: JavaType[]; imports: Import[]; hasPackage: boolean };

const identifier = /^[A-Za-z_$][\w$]*$/;
const modifiers = /^(?:public|protected|private|abstract|static|final|native|synchronized|transient|volatile|strictfp|default)$/;
const typeKinds = /^(?:class|interface|enum|record)$/;
const implicitlyImportedJavaTypes = /^java\.lang\.(?:[A-Za-z_$][\w$]*|\*)$/;
// Standard java.util types auto-imported by the LeetCode Java judge.
const documentedJudgeImports = [
    "java.util.*",
    "java.util.ArrayDeque",
    "java.util.ArrayList",
    "java.util.Arrays",
    "java.util.BitSet",
    "java.util.Collection",
    "java.util.Collections",
    "java.util.Comparator",
    "java.util.Deque",
    "java.util.HashMap",
    "java.util.HashSet",
    "java.util.Iterator",
    "java.util.LinkedHashMap",
    "java.util.LinkedHashSet",
    "java.util.LinkedList",
    "java.util.List",
    "java.util.Map",
    "java.util.NavigableMap",
    "java.util.NavigableSet",
    "java.util.Objects",
    "java.util.Optional",
    "java.util.PriorityQueue",
    "java.util.Queue",
    "java.util.Random",
    "java.util.Scanner",
    "java.util.Set",
    "java.util.Stack",
    "java.util.TreeMap",
    "java.util.TreeSet",
];
const judgeImportsByApp: Record<LeetCodeApp, ReadonlySet<string>> = {
    "leetcode": new Set(documentedJudgeImports),
    "leetcode.cn": new Set(documentedJudgeImports),
};
const unknownSource = "暂时无法识别这段 Java 代码的声明结构。";
const unknownTemplate = "暂时无法从题目的 Java 模板确定评测入口。";

function tokenize(text: string): Token[] | undefined {
    // Java expands Unicode escapes before lexing, including inside comments.
    if (/\\u+[0-9a-fA-F]{4}/.test(text)) { return undefined; }
    const pattern = /\s+|\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|"""(?:\\[\s\S]|(?!""")[\s\S])*"""|"(?:\\[^\r\n]|[^"\\\r\n])*"|'(?:\\[^\r\n]|[^'\\\r\n])*'|\.\.\.|[A-Za-z_$][\w$]*|[^\s]/g;
    const tokens: Token[] = [];
    const openings: number[] = [];
    const closing: { [key: string]: string } = { "}": "{", ")": "(", "]": "[" };
    for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
        const value = match[0];
        if (/^\s|^\/[/\*]/.test(value)) { continue; }
        if (value === '"' || value === "'" || (value === "/" && text[pattern.lastIndex] === "*")) { return undefined; }
        if (value === "{" || value === "(" || value === "[") {
            openings.push(tokens.length);
        } else if (value === "}" || value === ")" || value === "]") {
            const open = openings.pop();
            if (open === undefined || tokens[open].value !== closing[value]) { return undefined; }
            tokens[open].close = tokens.length;
        }
        tokens.push({ start: match.index, end: pattern.lastIndex, value });
    }
    return openings.length ? undefined : tokens;
}

function withoutAnnotations(tokens: Token[], start: number, end: number): string[] {
    const result: string[] = [];
    for (let i = start; i < end; i++) {
        const token = tokens[i];
        if (token.value !== "@" || tokens[i + 1]?.value === "interface") {
            result.push(token.value);
            continue;
        }
        i++;
        while (tokens[i + 1]?.value === "." && i + 2 < end) { i += 2; }
        if (tokens[i + 1]?.value === "(") { i = tokens[i + 1].close ?? i; }
    }
    return result;
}

function parseType(tokens: Token[], start: number, body: number, owner?: JavaType): JavaType | undefined {
    const header = withoutAnnotations(tokens, start, body);
    const kind = header.findIndex((value) => !modifiers.test(value));
    const keyword = header[kind] === "@" ? kind + 1 : kind;
    if (!typeKinds.test(header[keyword] || "") || !identifier.test(header[keyword + 1] || "")) { return undefined; }
    const type = {
        name: header[keyword + 1], kind: header[keyword], modifiers: header.slice(0, kind),
        start: tokens[start].start, end: tokens[tokens[body].close!].end, header: start, body, close: tokens[body].close!,
        methods: [], constructors: [], memberNames: [], members: [], children: [], owner,
    };
    readMembers(tokens, type);
    return type;
}

function normalizeType(parts: string[]): string {
    return parts.join("").replace(/\bjava\.(?:lang|util)\./g, "").replace(/\.\.\.$/, "[]");
}

function readFields(tokens: Token[], start: number, end: number, owner: JavaType): string[] {
    let name = "";
    let angles = 0;
    let assigned = false;
    let hasDeclarator = false;
    let identifiers = 0;
    const names: string[] = [];
    for (let i = start; i <= end; i++) {
        const token = tokens[i];
        const value = i === end ? ";" : token.value;
        if (i !== end && token.close !== undefined) {
            i = token.close;
        } else if (value === "<") {
            angles++;
        } else if (value === ">" && angles) {
            angles--;
        } else if (!angles) {
            if (/^[=,;]$/.test(value)) {
                if (name && !assigned && (hasDeclarator || identifiers > 1)) {
                    owner.memberNames.push(name);
                    names.push(name);
                    hasDeclarator = true;
                }
                name = "";
                identifiers = 0;
                assigned = value === "=";
            } else if (!assigned && identifier.test(value) && !modifiers.test(value)) {
                name = value;
                identifiers++;
            }
        }
    }
    return names;
}

function parseMember(tokens: Token[], start: number, end: number, owner: JavaType, closeToken: number): void {
    const header = withoutAnnotations(tokens, start, end);
    const opening = header.indexOf("(");
    const close = header.lastIndexOf(")");
    const name = header[opening - 1] || "";
    const memberRange = { start: tokens[start].start, end: tokens[closeToken].end, tokenStart: start, tokenEnd: closeToken };
    if (opening < 1 || close < opening || !identifier.test(name) || header.includes("=")) {
        const names = readFields(tokens, start, end, owner);
        if (names.length) {
            owner.members.push({ ...memberRange, kind: "field", names });
        }
        return;
    }
    const prefix = header.slice(0, opening - 1);
    let result = prefix.filter((value) => !modifiers.test(value));
    if (result[0] === "<") {
        let depth = 1;
        let index = 1;
        for (; index < result.length && depth; index++) {
            if (result[index] === "<") { depth++; }
            if (result[index] === ">") { depth--; }
        }
        result = result.slice(index);
    }
    const isConstructor = name === owner.name && !result.length;
    if (!isConstructor) { owner.memberNames.push(name); }
    if (prefix.includes("private")) {
        if (isConstructor) {
            owner.constructors.push("private");
        } else {
            owner.members.push({ ...memberRange, kind: "method", names: [name] });
        }
        return;
    }
    const parameters: string[] = [];
    let angleDepth = 0;
    let partStart = opening + 1;
    for (let i = partStart; i <= close; i++) {
        if (header[i] === "<") { angleDepth++; }
        if (header[i] === ">") { angleDepth--; }
        if ((header[i] !== "," || angleDepth) && i !== close) { continue; }
        if (i === close && i === partStart && !parameters.length) { break; }
        const part = header.slice(partStart, i).filter((value) => value !== "final");
        let variable = part.length - 1;
        while (variable > 1 && part[variable] === "]" && part[variable - 1] === "[") { variable -= 2; }
        if (variable < 1 || !identifier.test(part[variable])) { return; }
        parameters.push(normalizeType(part.slice(0, variable).concat(part.slice(variable + 1))));
        partStart = i + 1;
    }
    if (angleDepth) { return; }
    const signature = `(${parameters.join(",")})`;
    if (isConstructor) {
        owner.constructors.push(signature);
    } else if (result.length) {
        const suffix = header.slice(close + 1);
        const extraDimensions = suffix.slice(0, suffix.includes("throws") ? suffix.indexOf("throws") : suffix.length);
        const staticPrefix = prefix.includes("static") ? "static " : "";
        const fullSignature = `${staticPrefix}${name}${signature}:${normalizeType(result.concat(extraDimensions))}`;
        owner.methods.push(fullSignature);
        owner.members.push({ ...memberRange, kind: "method", names: [name], signature: fullSignature });
    }
}

function readMembers(tokens: Token[], owner: JavaType): void {
    let start = owner.body + 1;
    for (let i = start; i < owner.close; i++) {
        const token = tokens[i];
        if (token.value === "{" || token.value === ";") {
            const child = token.value === "{" ? parseType(tokens, start, i, owner) : undefined;
            const endToken = token.close ?? i;
            // Field initializers may contain bodies followed by more of the same expression.
            const isFieldBody = token.value === "{" && !child && tokens.slice(start, i).some((item) => item.value === "=");
            if (child) {
                owner.children.push(child);
                owner.members.push({
                    start: child.start,
                    end: child.end,
                    kind: "type",
                    names: [child.name],
                    tokenStart: child.header,
                    tokenEnd: child.close,
                });
            } else if (!isFieldBody) {
                parseMember(tokens, start, i, owner, endToken);
            }
            if (token.close !== undefined) { i = token.close; }
            if (!isFieldBody) { start = i + 1; }
        } else if (token.close !== undefined) {
            i = token.close;
        }
    }
}

function parseJava(text: string, judgeImports?: ReadonlySet<string>): JavaSource | undefined {
    const tokens = tokenize(text);
    if (!tokens?.length) { return undefined; }
    const types: JavaType[] = [];
    const imports: Import[] = [];
    let hasPackage = false;
    for (let i = 0; i < tokens.length;) {
        const token = tokens[i];
        if (token.value === ";") { i++; continue; }
        if (!types.length && (token.value === "package" || token.value === "import")) {
            let end = i + 1;
            while (tokens[end] && (identifier.test(tokens[end].value) || /^[.*]$/.test(tokens[end].value))) { end++; }
            if (tokens[end]?.value !== ";" || end === i + 1) { return undefined; }
            if (token.value === "import") {
                const name = tokens[end - 1].value;
                const modifier = /^(?:static|module)$/.test(tokens[i + 1].value) ? tokens[i + 1].value : "";
                const target = tokens.slice(i + (modifier ? 2 : 1), end).map((part) => part.value).join("");
                imports.push({ start: token.start, end: tokens[end].end, name: name === "*" || modifier === "module" ? undefined : name,
                    statement: `import ${modifier ? `${modifier} ` : ""}${target};`,
                    judgeProvided: !modifier && (implicitlyImportedJavaTypes.test(target) || judgeImports?.has(target) === true) });
            } else {
                if (hasPackage || imports.length) { return undefined; }
                hasPackage = true;
            }
            i = end + 1;
            continue;
        }
        let body = i;
        while (tokens[body] && tokens[body].value !== "{" && tokens[body].value !== ";") {
            body = (tokens[body].close ?? body) + 1;
        }
        if (tokens[body]?.value !== "{") { return undefined; }
        const type = parseType(tokens, i, body);
        if (!type) { return undefined; }
        types.push(type);
        i = type.close + 1;
    }
    return { tokens, types, imports, hasPackage };
}

function expectedEntry(template: string): JavaType | undefined {
    const types = parseJava(template)?.types;
    if (!types || types.length !== 1 || types[0].kind !== "class") { return undefined; }
    const entry = types[0];
    if (!entry.methods.length && !entry.constructors.length) { return undefined; }
    return entry;
}

function matchesEntry(type: JavaType, entry: JavaType): boolean {
    const available = type.constructors.length ? type.constructors : ["()"];
    const required = entry.constructors.length ? entry.constructors : ["()"];
    return type.kind === "class" && !type.modifiers.some((value) => /^(?:private|protected|static|abstract)$/.test(value))
        && required.every((signature) => available.includes(signature))
        && entry.methods.every((signature) => type.methods.includes(signature) || type.methods.includes(`static ${signature}`));
}

function allTypes(types: JavaType[]): JavaType[] {
    const result: JavaType[] = [];
    for (const type of types) { result.push(type, ...allTypes(type.children)); }
    return result;
}

function requiredParts(source: JavaSource, entry: JavaType): { declarations: JavaType[];
    requiredImports: Import[]; optionalImports: Import[] } | string {
    const related = [entry];
    const scope: JavaType[] = [];
    for (let owner = entry.owner; owner; owner = owner.owner) { scope.push(...owner.children); }
    scope.push(...source.types);
    const names = new Set<string>();
    // Iterate through helpers appended to the list as well as the entry.
    for (const type of related) {
        const enclosingNames = new Set<string>();
        for (let owner = type.owner; owner; owner = owner.owner) {
            owner.memberNames.forEach((name) => enclosingNames.add(name));
        }
        const ownNames = new Set(type.memberNames);
        for (let i = type.header; i < type.close; i++) {
            const token = source.tokens[i];
            if (identifier.test(token.value)) { names.add(token.value); }
            if (enclosingNames.has(token.value) && !ownNames.has(token.value) && source.tokens[i - 1]?.value !== ".") {
                return `${type.name} 引用了外层类的成员 ${token.value}，无法单独提交。`;
            }
        }
        const contained = new Set(allTypes(related).map((item) => item.name));
        for (const local of scope) {
            if (local.name !== entry.name && !contained.has(local.name) && names.has(local.name)) {
                if (local.start < entry.start && local.end > entry.end) {
                    return `${type.name} 引用了外层类 ${local.name}，无法单独提交。`;
                }
                related.push(local);
                contained.add(local.name);
            }
        }
    }
    const imports = source.imports.filter(({ name }) => !name || names.has(name));
    // Explicit type imports can disambiguate names when another package is imported on demand.
    const otherWildcard = imports.some((item) => !item.name && !item.judgeProvided);
    const optionalImports = imports.filter((item) => item.judgeProvided && (!item.name || !otherWildcard));
    return { declarations: related, requiredImports: imports.filter((item) => !optionalImports.includes(item)), optionalImports };
}

function wholeLines(text: string, parts: Range[]): Range {
    const start = Math.min(...parts.map((part) => part.start));
    const end = Math.max(...parts.map((part) => part.end));
    const newline = text.indexOf("\n", end);
    return {
        start: text.lastIndexOf("\n", start - 1) + 1,
        end: newline < 0 ? text.length : text[newline - 1] === "\r" ? newline - 1 : newline,
    };
}

function isSolutionMethodEntry(entry: JavaType): boolean {
    return entry.name === "Solution" && !entry.constructors.length && entry.methods.length > 0;
}

function matchesMethods(type: JavaType, entry: JavaType): boolean {
    return entry.methods.every((signature) => type.methods.includes(signature) || type.methods.includes(`static ${signature}`));
}

function requiredMembers(source: JavaSource, owner: JavaType, entry: JavaType): {
    members: JavaMember[];
    requiredImports: Import[];
} | string {
    const related = owner.members.filter((member) => member.kind === "method" && member.signature
        && entry.methods.some((signature) => member.signature === signature || member.signature === `static ${signature}`));
    if (!related.length) {
        return `${owner.name} 中找不到与题目 Java 模板匹配的入口方法。`;
    }
    const names = new Set<string>();
    const included = new Set<JavaMember>(related);
    for (const member of related) {
        for (let i = member.tokenStart; i <= member.tokenEnd; i++) {
            const token = source.tokens[i];
            if (!identifier.test(token.value)) { continue; }
            names.add(token.value);
            if (token.value === owner.name) {
                return `入口方法引用了外层类 ${owner.name}，无法自动包装为 Solution 提交。`;
            }
        }
        for (const sibling of owner.members) {
            if (!included.has(sibling) && sibling.names.some((name) => names.has(name))) {
                included.add(sibling);
                related.push(sibling);
            }
        }
    }
    const imports = source.imports.filter(({ name }) => !name || names.has(name));
    const otherWildcard = imports.some((item) => !item.name && !item.judgeProvided);
    const optionalImports = imports.filter((item) => item.judgeProvided && (!item.name || !otherWildcard));
    return { members: related, requiredImports: imports.filter((item) => !optionalImports.includes(item)) };
}

function validateMemberRange(text: string, source: JavaSource, entry: JavaType, range: Range): RangeCheck {
    const slice = text.slice(range.start, range.end);
    const wrapped = parseJava(`class Solution {\n${slice}\n}`);
    if (!wrapped || wrapped.types.length !== 1 || !matchesEntry(wrapped.types[0], entry)) {
        return { reason: unknownSource };
    }
    const owner = allTypes(source.types).find((type) =>
        source.tokens[type.body].end <= range.start && range.end <= source.tokens[type.close].start);
    if (!owner) { return { reason: unknownSource }; }
    const parts = requiredMembers(source, owner, entry);
    if (typeof parts === "string") { return { reason: parts }; }
    const outside = (part: Range) => part.start < range.start || part.end > range.end;
    if (parts.members.some(outside)) {
        return { reason: `提交范围还需要包含入口方法使用的同类辅助成员。` };
    }
    const unverifiedImports = parts.requiredImports.filter(outside).map((item) => item.statement);
    return unverifiedImports.length ? { entry: entry.name, unverifiedImports } : { entry: entry.name };
}

function validateRange(text: string, source: JavaSource, entry: JavaType, range: Range): RangeCheck {
    if (range.start < 0 || range.end > text.length || range.start >= range.end) { return { reason: unknownSource }; }
    const fragment = parseJava(text.slice(range.start, range.end));
    if (!fragment) {
        return isSolutionMethodEntry(entry) ? validateMemberRange(text, source, entry, range) : { reason: unknownSource };
    }
    if (fragment.hasPackage) { return { reason: "提交范围包含本地 package 声明。" }; }
    const classes = fragment.types.filter((type) => type.name === entry.name);
    if (classes.length !== 1) { return { reason: `提交范围需要一个顶层 ${entry.name} 类。` }; }
    if (!matchesEntry(classes[0], entry)) { return { reason: `${entry.name} 的声明与题目 Java 模板不匹配。` }; }
    if (fragment.types.some((type) => type.modifiers.some((value) => /^(?:private|protected|static)$/.test(value)))) {
        return { reason: "提交范围包含不能直接作为顶层声明的辅助类型。" };
    }
    const original = allTypes(source.types).find((type) => type.start === range.start + classes[0].start);
    if (!original) { return { reason: unknownSource }; }
    const parts = requiredParts(source, original);
    if (typeof parts === "string") { return { reason: parts }; }
    const outside = (part: Range) => part.start < range.start || part.end > range.end;
    if (parts.declarations.some(outside)) {
        return { reason: `提交范围还需要包含 ${entry.name} 使用的本地辅助类。` };
    }
    const unverifiedImports = parts.requiredImports.filter(outside).map((item) => item.statement);
    return unverifiedImports.length ? { entry: entry.name, unverifiedImports } : { entry: entry.name };
}

export function isValidJavaSource(text: string): boolean {
    const source = parseJava(text);
    return !!source && source.types.length > 0;
}

export function adaptJavaSubmission(code: string): string {
    if (isValidJavaSource(code)) {
        return code;
    }
    const wrapped = `class Solution {\n${code}\n}`;
    return isValidJavaSource(wrapped) ? wrapped : code;
}

export function checkSubmissionRange(text: string, template: string, range: Range, app: LeetCodeApp): RangeCheck {
    const entry = expectedEntry(template);
    const source = parseJava(text, judgeImportsByApp[app]);
    if (!entry || !source) { return { reason: !entry ? unknownTemplate : unknownSource }; }
    return validateRange(text, source, entry, range);
}

export function findSubmissionRanges(text: string, template: string, app: LeetCodeApp): { ranges: EntryRange[]; reason?: string } {
    const entry = expectedEntry(template);
    const source = parseJava(text, judgeImportsByApp[app]);
    if (!entry || !source) { return { ranges: [], reason: !entry ? unknownTemplate : unknownSource }; }
    const candidates = allTypes(source.types).filter((type) => type.name === entry.name);
    const ranges: EntryRange[] = [];
    let dependencyConflict: string | undefined;
    for (const candidate of candidates) {
        if (!matchesEntry(candidate, entry)) { continue; }
        const parts = requiredParts(source, candidate);
        if (typeof parts === "string") {
            dependencyConflict = parts;
            continue;
        }
        const required = [...parts.declarations, ...parts.requiredImports];
        const options = [[...required, ...parts.optionalImports]];
        if (parts.optionalImports.length) { options.push(required); }
        if (parts.requiredImports.length) { options.push(parts.declarations); }
        for (const option of options) {
            const range = wholeLines(text, option);
            const result = validateRange(text, source, entry, range);
            if (!result.entry) { continue; }
            if (!ranges.some((existing) => existing.start === range.start && existing.end === range.end)) {
                ranges.push({ ...range, entry: result.entry, unverifiedImports: result.unverifiedImports });
            }
            break;
        }
    }
    if (ranges.length) { return { ranges }; }
    if (!candidates.length && isSolutionMethodEntry(entry)) {
        for (const owner of allTypes(source.types)) {
            if (owner.kind !== "class" || !matchesMethods(owner, entry)) { continue; }
            const parts = requiredMembers(source, owner, entry);
            if (typeof parts === "string") {
                dependencyConflict = parts;
                continue;
            }
            const range = wholeLines(text, parts.members);
            const result = validateRange(text, source, entry, range);
            if (!result.entry) { continue; }
            if (!ranges.some((existing) => existing.start === range.start && existing.end === range.end)) {
                ranges.push({ ...range, entry: result.entry, unverifiedImports: result.unverifiedImports });
            }
        }
        if (ranges.length) { return { ranges }; }
        if (dependencyConflict) { return { ranges, reason: dependencyConflict }; }
    }
    if (!candidates.length) { return { ranges, reason: `找不到题目 Java 模板需要的 ${entry.name} 类。` }; }
    if (!candidates.some((candidate) => matchesEntry(candidate, entry))) {
        return { ranges, reason: `${entry.name} 的声明与题目 Java 模板不匹配。` };
    }
    return { ranges, reason: dependencyConflict || `无法在一对提交标记中同时保留顶层 ${entry.name} 及其所需的 import 或辅助类。` };
}
