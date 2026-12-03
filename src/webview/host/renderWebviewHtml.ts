import { randomBytes } from "crypto";
import * as vscode from "vscode";

export function renderWebviewHtml(webview: vscode.Webview, extensionUri: vscode.Uri, surface: "sidebar" | "results" | "account"): string {
    const root = vscode.Uri.joinPath(extensionUri, "out", "webview");
    const base = `${webview.asWebviewUri(root).toString()}/`;
    const script = webview.asWebviewUri(vscode.Uri.joinPath(root, "webview.js"));
    const stylesheet = webview.asWebviewUri(vscode.Uri.joinPath(root, "webview.css"));
    const nonce = randomBytes(16).toString("hex");
    const source = webview.cspSource;
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri ${source};
        script-src 'nonce-${nonce}' ${source}; style-src ${source}; style-src-attr 'unsafe-inline';
        img-src ${source} data: https://leetcode.cn https://leetcode.com https://assets.leetcode.com https://assets.leetcode.cn https://pic.leetcode.cn https://static.leetcode.cn;
        font-src ${source}; connect-src 'none'; frame-src 'none'; form-action 'none';">
    <base href="${escapeAttribute(base)}">
    <link rel="stylesheet" href="${escapeAttribute(stylesheet.toString())}">
    <title>${surface === "account" ? "登录状态" : "算法练习"}</title>
</head>
<body data-surface="${surface}">
    <div id="root"></div>
    <script nonce="${nonce}" src="${escapeAttribute(script.toString())}"></script>
</body>
</html>`;
}

function escapeAttribute(value: string): string {
    return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
