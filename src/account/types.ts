export type AccountProfile = {
    displayName?: string;
    avatarUrl?: string;
    ranking?: number;
    following?: number;
    followers?: number;
    progress?: {
        solved: number;
        total: number;
        attempted?: number;
        difficulties: Array<{
            difficulty: "Easy" | "Medium" | "Hard";
            solved: number;
            total: number;
            attempted?: number;
            beats?: number;
        }>;
    };
    submission?: { accepted: number; total: number };
};

export type SubmissionCalendar = {
    activeYears: number[];
    startDate: string;
    endDate: string;
    totalSubmissions: number;
    activeDays: number;
    streak: number;
    days: Record<string, number>;
};
