import { createLeetCodeClient, isAuthenticationError } from "../client/httpClient";
import { Endpoint, LeetCodeApp } from "../shared";

export type QuestionLikes = {
    likes: number;
    liked: boolean;
};

export type QuestionFavorite = {
    id: string;
    name: string;
    containsQuestion: boolean;
    isDefaultList: boolean;
};

type MutationResult = {
    ok: boolean;
};

async function request<T>(app: LeetCodeApp, slug: string, query: string, variables: Record<string, unknown>): Promise<T> {
    const client = createLeetCodeClient();
    if (app !== "leetcode.cn" || client.endpoint !== Endpoint.LeetCodeCN) {
        throw new Error("此操作目前适用于力扣中国站。");
    }
    if (!/^[a-z0-9][a-z0-9-]*$/i.test(slug)) {
        throw new Error("无法识别当前题目的链接。");
    }
    try {
        return await client.graphql<T>(query, variables, { referer: `/problems/${slug}/description/`, requireAuth: true });
    } catch (error) {
        if (isAuthenticationError(error)) {
            throw new Error("请重新登录力扣后重试。");
        }
        throw new Error("力扣未能完成请求，请稍后重试。");
    }
}

export async function readQuestionLikes(app: LeetCodeApp, slug: string): Promise<QuestionLikes> {
    const { question } = await request<{ question?: { likes: number; isLiked: boolean | null } }>(app, slug, `
        query questionDetail($titleSlug: String!) {
            question(titleSlug: $titleSlug) { likes isLiked }
        }
    `, { titleSlug: slug });
    if (!question || !Number.isInteger(question.likes) || question.likes < 0
        || (question.isLiked !== null && typeof question.isLiked !== "boolean")) {
        throw new Error("力扣没有返回有效的点赞状态。");
    }
    return { likes: question.likes, liked: question.isLiked === true };
}

export async function toggleQuestionLike(app: LeetCodeApp, slug: string): Promise<void> {
    // The site sends the same upvote operation again to cancel an existing upvote.
    const { like } = await request<{ like?: MutationResult }>(app, slug, `
        mutation likeQuestion($titleSlug: String!, $isLike: Boolean!) {
            like(titleSlug: $titleSlug, isLike: $isLike) { ok error likeResult }
        }
    `, { titleSlug: slug, isLike: true });
    if (like?.ok !== true) {
        throw new Error("点赞状态更新失败，请稍后重试。");
    }
}

export async function readQuestionFavorites(app: LeetCodeApp, slug: string): Promise<QuestionFavorite[]> {
    type FavoriteList = {
        favorites?: Array<{ slug: string; name: string; hasCurrentQuestion: boolean | null; isDefaultList: boolean }>;
    };
    const { myCreatedFavoriteList } = await request<{ myCreatedFavoriteList?: FavoriteList }>(app, slug, `
        query myCreatedFavoriteList($currentQuestionSlug: String) {
            myCreatedFavoriteList(currentQuestionSlug: $currentQuestionSlug) {
                favorites { slug name hasCurrentQuestion isDefaultList }
            }
        }
    `, { currentQuestionSlug: slug });
    const favorites = myCreatedFavoriteList?.favorites;
    if (!Array.isArray(favorites)) {
        throw new Error("力扣没有返回有效的题单列表。");
    }
    return favorites.map((favorite) => {
        if (typeof favorite?.slug !== "string" || !favorite.slug || typeof favorite.name !== "string"
            || (favorite.hasCurrentQuestion !== null && typeof favorite.hasCurrentQuestion !== "boolean")) {
            throw new Error("力扣没有返回有效的题单状态。");
        }
        return { id: favorite.slug, name: favorite.name, containsQuestion: favorite.hasCurrentQuestion === true, isDefaultList: favorite.isDefaultList };
    });
}

export async function setQuestionFavorite(app: LeetCodeApp, slug: string, listId: string, containsQuestion: boolean): Promise<void> {
    const operation = containsQuestion ? "addQuestionToFavoriteV2" : "removeQuestionFromFavoriteV2";
    const result = await request<Partial<Record<typeof operation, MutationResult>>>(app, slug, `
        mutation ${operation}($favoriteSlug: String!, $questionSlug: String!) {
            ${operation}(favoriteSlug: $favoriteSlug, questionSlug: $questionSlug) { ok error }
        }
    `, { favoriteSlug: listId, questionSlug: slug });
    if (result[operation]?.ok !== true) {
        throw new Error("题单收藏状态更新失败，请稍后重试。");
    }
}
