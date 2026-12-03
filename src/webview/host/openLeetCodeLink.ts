import * as vscode from "vscode";

export function openLeetCodeLink(value: unknown): Promise<void> {
    return openAllowedLink(value, false);
}

export function openSidebarLink(value: unknown): Promise<void> {
    return openAllowedLink(value, true);
}

async function openAllowedLink(value: unknown, allowCourseLinks: boolean): Promise<void> {
    if (typeof value !== "string") {
        return;
    }
    try {
        const url = new URL(value);
        if (url.protocol !== "https:" || url.username || url.password || url.port) {
            return;
        }
        const leetCode = ["leetcode.cn", "leetcode.com", "www.leetcode.cn", "www.leetcode.com"].includes(url.hostname);
        const course = url.hostname === "www.bilibili.com" || (url.hostname === "github.com"
            && url.pathname.startsWith("/algorithmzuo/algorithm-journey/") && !/%(?:2f|5c)/i.test(url.pathname));
        if (leetCode || (allowCourseLinks && course)) {
            await vscode.env.openExternal(vscode.Uri.parse(url.href));
        }
    } catch {
        // Ignore malformed links and schemes outside the problem browser.
    }
}
