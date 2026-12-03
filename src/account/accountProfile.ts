import { createLeetCodeClient } from "../client/httpClient";
import { Endpoint } from "../shared";
import type { AccountProfile, SubmissionCalendar } from "./types";

const profileQuery = `
    query accountProfile($userSlug: String!) {
        userProfilePublicProfile(userSlug: $userSlug) {
            siteRanking
            profile {
                userSlug
                realName
                userAvatar
            }
        }
        following(userSlug: $userSlug) { allNum }
        followers(userSlug: $userSlug) { allNum }
        userProfileUserQuestionProgressV2(userSlug: $userSlug) {
            numAcceptedQuestions { count difficulty }
            numFailedQuestions { count difficulty }
            numUntouchedQuestions { count difficulty }
            userSessionBeatsPercentage { difficulty percentage }
        }
        userProfileUserQuestionSubmitStats(userSlug: $userSlug) {
            acSubmissionNum { count difficulty }
            totalSubmissionNum { count difficulty }
        }
    }
`;

const submissionCalendarQuery = `
    query userProfileCalendar($userSlug: String!, $year: Int) {
        userCalendar(userSlug: $userSlug, year: $year) {
            activeYears
            submissionCalendar
            totalActiveDays
            recentStreak
        }
    }
`;

const calendarVisibilityQuery = `
    query submissionCalendarVisibility($userSlug: String!) {
        activityConfig(userSlug: $userSlug, verb: DISPLAY_HEATMAP) {
            verb
            allowDisplay
        }
    }
`;

type QuestionCount = { difficulty: string; count: number };
type QuestionProgress = {
    numAcceptedQuestions: QuestionCount[];
    numFailedQuestions: QuestionCount[];
    numUntouchedQuestions: QuestionCount[];
    userSessionBeatsPercentage?: Array<{ difficulty: string; percentage: number | null }> | null;
};
type QuestionSubmissionStats = {
    acSubmissionNum: QuestionCount[];
    totalSubmissionNum: QuestionCount[];
};
type ProfileResponse = {
    userProfilePublicProfile?: {
        siteRanking?: number | null;
        profile?: {
            userSlug?: string | null;
            realName?: string | null;
            userAvatar?: string | null;
        } | null;
    } | null;
    following?: { allNum?: number | null } | null;
    followers?: { allNum?: number | null } | null;
    userProfileUserQuestionProgressV2?: QuestionProgress | null;
    userProfileUserQuestionSubmitStats?: QuestionSubmissionStats | null;
};
type CalendarResponse = {
    userCalendar?: {
        activeYears: number[];
        submissionCalendar?: string | null;
        totalActiveDays: number;
        recentStreak: number;
    } | null;
};

const difficulties = ["Easy", "Medium", "Hard"] as const;
const avatarOrigins = new Set([
    "https://leetcode.cn",
    "https://assets.leetcode.cn",
    "https://pic.leetcode.cn",
    "https://static.leetcode.cn",
]);
const shanghaiDateFormat = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
});
const calendarUnavailable = "暂时无法读取提交记录。";

function nonnegativeCount(value: number | null | undefined): number | undefined {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

function avatarUrl(value?: string | null): string | undefined {
    if (!value) { return; }
    try {
        const url = new URL(value);
        return avatarOrigins.has(url.origin) && !url.username && !url.password ? url.href : undefined;
    } catch {
        return undefined;
    }
}

function questionProgress(value?: QuestionProgress | null): AccountProfile["progress"] {
    if (!value) { return; }
    const {
        numAcceptedQuestions: accepted,
        numFailedQuestions: failed,
        numUntouchedQuestions: untouched,
        userSessionBeatsPercentage: beatPercentages,
    } = value;
    if (![accepted, failed, untouched].every(Array.isArray)
        || accepted.length + failed.length + untouched.length === 0) { return; }

    let solved = 0;
    let attempted = 0;
    let total = 0;
    const count = (rows: QuestionCount[], difficulty: string) =>
        nonnegativeCount(rows.find((row) => row.difficulty === difficulty)?.count);
    const difficultySummary = difficulties.map((difficulty) => {
        const key = difficulty.toUpperCase();
        const acceptedCount = count(accepted, key) ?? 0;
        const failedCount = count(failed, key);
        const difficultyTotal = acceptedCount + (failedCount ?? 0) + (count(untouched, key) ?? 0);
        const percentage = beatPercentages?.find((row) => row.difficulty === key)?.percentage;
        const beats = typeof percentage === "number" && percentage >= 0 && percentage <= 100 ? percentage : undefined;
        solved += acceptedCount;
        attempted += failedCount ?? 0;
        total += difficultyTotal;
        return { difficulty, solved: acceptedCount, total: difficultyTotal, attempted: failedCount, beats };
    });
    return { solved, attempted, total, difficulties: difficultySummary };
}

function submissionStats(value?: QuestionSubmissionStats | null): AccountProfile["submission"] {
    if (!value) { return; }
    const counts = [value.acSubmissionNum, value.totalSubmissionNum];
    if (counts.some((list) => !Array.isArray(list) || list.some((row) => nonnegativeCount(row?.count) === undefined))) {
        return;
    }
    const [accepted, total] = counts.map((list) => list.reduce((sum, row) => sum + row.count, 0));
    return accepted <= total ? { accepted, total } : undefined;
}

async function request<T>(
    path: string,
    query: string,
    variables: { userSlug: string; year?: number },
    errorMessage = "暂时无法连接力扣，请稍后重试。",
): Promise<T | undefined> {
    const client = createLeetCodeClient();
    try {
        if (client.endpoint !== Endpoint.LeetCodeCN) {
            throw new Error(errorMessage);
        }
        return await client.graphql<T>(query, variables, {
            path,
            referer: `/u/${encodeURIComponent(variables.userSlug)}/`,
            anonymous: true,
            allowPartialData: true,
        });
    } catch {
        throw new Error(errorMessage);
    }
}

export async function fetchAccountProfile(username: string): Promise<AccountProfile> {
    const response = await request<ProfileResponse>("/graphql/", profileQuery, { userSlug: username });
    const publicProfile = response?.userProfilePublicProfile;
    const profile = publicProfile?.profile;
    if (!publicProfile || !profile) {
        throw new Error("力扣没有返回此账号的公开资料。");
    }
    return {
        displayName: profile.realName?.trim() || profile.userSlug?.trim() || undefined,
        avatarUrl: avatarUrl(profile.userAvatar),
        ranking: nonnegativeCount(publicProfile.siteRanking),
        following: nonnegativeCount(response?.following?.allNum),
        followers: nonnegativeCount(response?.followers?.allNum),
        progress: questionProgress(response?.userProfileUserQuestionProgressV2),
        submission: submissionStats(response?.userProfileUserQuestionSubmitStats),
    };
}

function shanghaiDate(timestamp: number): string {
    const parts = shanghaiDateFormat.formatToParts(timestamp);
    const part = (type: string) => parts.find((datePart) => datePart.type === type)?.value;
    return `${part("year")}-${part("month")}-${part("day")}`;
}

function calendarRange(now: number, today: string, year?: number): { startDate: string; endDate: string; firstTimestamp?: number } {
    if (year !== undefined) {
        const yearText = String(year).padStart(4, "0");
        return { startDate: `${yearText}-01-01`, endDate: `${yearText}-12-31` };
    }

    const [currentYear, month, day] = today.split("-").map(Number);
    const previousYear = currentYear - 1;
    const lastDay = new Date(Date.UTC(previousYear, month, 0)).getUTCDate();
    const startDate = new Date(Date.UTC(previousYear, month - 1, Math.min(day, lastDay))).toISOString().slice(0, 10);
    const firstTimestamp = now - (Date.parse(today) - Date.parse(startDate));
    return { startDate, endDate: today, firstTimestamp };
}

export async function fetchSubmissionCalendar(username: string, year?: number): Promise<SubmissionCalendar> {
    if (year !== undefined && (!Number.isInteger(year) || year < 1 || year > 9999)) {
        throw new Error("无法识别提交日历的年份。");
    }
    const now = Date.now();
    const today = shanghaiDate(now);
    const response = await request<CalendarResponse>(
        "/graphql/noj-go/", submissionCalendarQuery, { userSlug: username, year }, calendarUnavailable,
    );
    const calendar = response?.userCalendar;
    const activeDays = nonnegativeCount(calendar?.totalActiveDays);
    const streak = nonnegativeCount(calendar?.recentStreak);
    if (!calendar || !Array.isArray(calendar.activeYears) || activeDays === undefined || streak === undefined) {
        throw new Error(calendarUnavailable);
    }
    let submissions: Record<string, number>;
    try {
        submissions = JSON.parse(calendar.submissionCalendar || "{}");
        if (!submissions || typeof submissions !== "object" || Array.isArray(submissions)) {
            throw new Error();
        }
    } catch {
        throw new Error(calendarUnavailable);
    }

    if (calendar.activeYears.length === 0 && activeDays === 0 && streak === 0 && Object.keys(submissions).length === 0) {
        const visibility = await request<{ activityConfig?: Array<{ verb: string; allowDisplay: boolean }> }>(
            "/graphql/noty", calendarVisibilityQuery, { userSlug: username }, calendarUnavailable,
        );
        const settings = visibility?.activityConfig;
        if (!Array.isArray(settings)
            || settings.some((config) => config?.verb !== "DISPLAY_HEATMAP" || typeof config.allowDisplay !== "boolean")) {
            throw new Error(calendarUnavailable);
        }
        if (settings.some((config) => !config.allowDisplay)) {
            throw new Error("该账号未公开提交记录。");
        }
    }

    const { startDate, endDate, firstTimestamp } = calendarRange(now, today, year);
    const days: Record<string, number> = {};
    let totalSubmissions = 0;
    for (const [key, rawCount] of Object.entries(submissions)) {
        const timestamp = Number(key) * 1000;
        const count = nonnegativeCount(rawCount);
        if (!/^\d+$/.test(key) || !Number.isFinite(new Date(timestamp).getTime()) || count === undefined) { continue; }
        const date = shanghaiDate(timestamp);
        if (date < startDate || date > endDate) { continue; }
        days[date] = (days[date] ?? 0) + count;
        // The website draws the complete first day but counts submissions after the rolling start time.
        if (firstTimestamp === undefined || (timestamp >= firstTimestamp && timestamp <= now)) {
            totalSubmissions += count;
        }
    }
    const currentYear = Number(today.slice(0, 4));
    const activeYears = [...new Set(calendar.activeYears.filter((activeYear) =>
        Number.isInteger(activeYear) && activeYear > 0 && activeYear < currentYear))].sort((a, b) => b - a);
    return { activeYears, startDate, endDate, totalSubmissions, activeDays, streak, days };
}
