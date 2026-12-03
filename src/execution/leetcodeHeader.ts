import * as path from "path";
import type { LeetCodeApp } from "../shared";

export const leetCodeHeaderPattern = /@lc app=(\S+) id=([^\r\n]+?) lang=(\S+)/;

export function readLeetCodeHeader(content: string): { app: LeetCodeApp; id: string; lang: string } | undefined {
    const match = content.match(leetCodeHeaderPattern);
    return match && (match[1] === "leetcode" || match[1] === "leetcode.cn")
        ? { app: match[1], id: match[2], lang: match[3] }
        : undefined;
}

export function getNodeIdFromText(fsPath: string, fileContent: string): string {
    let id = readLeetCodeHeader(fileContent)?.id;
    const matchResults: RegExpMatchArray | null = fileContent.match(/@lc.+id=(.+?) /);
    if (!id && matchResults && matchResults.length === 2) {
        id = matchResults[1];
    }
    // Try to get id from file name if getting from comments failed
    if (!id) {
        id = path.basename(fsPath).split(".")[0];
    }

    return id;
}
