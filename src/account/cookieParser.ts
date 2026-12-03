const cookieHeader = /^cookie\s*:\s*/i;
const loginField = /^\s*(leetcode_session|csrftoken)\s*=([\s\S]*)$/i;
// Cookie values must fit in a single HTTP header.
const cookieValue = /^[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]+$/;

function unquote(input: string): string {
    const trimmed = input.trim();
    return (/^\$?(["'])([\s\S]*)\1$/.exec(trimmed)?.[2] ?? trimmed).trim();
}

function readCurlCookies(input: string): string[] {
    const isCmd = /\s\^"|\^[ \t]*\r?\n/.test(input);
    const joined = input.replace(/(?:\\|\^)[ \t]*\r?\n/g, "");
    const command = isCmd ? joined.replace(/\^(.)/g, "$1") : joined;
    // Keep quoted arguments together so cookie options in unrelated headers or payloads are ignored.
    const args = command.match(/(?:\$'(?:\\.|[^'\\])*'|'[^']*'|"(?:\\.|[^"\\])*"|\\.|[^\s"'\\])+/g) ?? [];
    const cookies: string[] = [];
    for (let index = 1; index < args.length; index++) {
        const option = /^(-H|-b|--header(?==|$)|--cookie(?==|$))=?([\s\S]*)$/.exec(args[index]);
        if (!option) {
            continue;
        }
        const value = unquote(option[2] || args[++index] || "").replace(/\\"/g, '"');
        if (option[1] === "-b" || option[1] === "--cookie") {
            cookies.push(value);
        } else if (cookieHeader.test(value)) {
            cookies.push(value.replace(cookieHeader, ""));
        }
    }
    return cookies;
}

export function parseLoginCookies(input: string): string {
    const text = unquote(input);
    if (!text) {
        throw new Error("请粘贴从力扣网页复制的 Cookie 或 cURL 命令。");
    }
    const cookies = /^curl(?:\.exe)?(?:\s|$)/i.test(text) ? readCurlCookies(text) : [text.replace(cookieHeader, "")];
    const fields = new Map<string, string>();
    for (const cookie of cookies) {
        for (const pair of unquote(cookie).split(/[;\n]/)) {
            const field = loginField.exec(pair);
            if (!field) {
                continue;
            }
            const [, name, rawValue] = field;
            const value = unquote(rawValue);
            if (value && !cookieValue.test(value)) {
                throw new Error("Cookie 格式不正确，请重新复制力扣网页的 Cookie 或 cURL 命令。");
            }
            fields.set(name.toLowerCase(), value);
        }
    }

    const session = fields.get("leetcode_session");
    const csrf = fields.get("csrftoken");
    if (!session || !csrf) {
        const missing = [!session && "LEETCODE_SESSION", !csrf && "csrftoken"].filter(Boolean).join("、");
        throw new Error(`缺少 ${missing}。请在「登录状态」面板依次选择 LEETCODE_SESSION 和 csrftoken，粘贴各自的 Value，或重新复制完整的 Cookie / cURL。`);
    }
    return `LEETCODE_SESSION=${session}; csrftoken=${csrf}`;
}
