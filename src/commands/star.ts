// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import { outputChannel } from "../utils/outputChannel";
import { createLeetCodeClient } from "../client/httpClient";
import { problemCatalog } from "../problems/problemCatalog";
import { IProblem } from "../shared";
import { DialogType, promptForOpenOutputChannel } from "../utils/uiUtils";

type FavoritesResponse = {
    favorites: { private_favorites: Array<{ id_hash: string; name: string }> };
};

export function addFavorite(problem: IProblem): Promise<void> {
    return setFavorite(problem, true);
}

export function removeFavorite(problem: IProblem): Promise<void> {
    return setFavorite(problem, false);
}

async function setFavorite(problem: IProblem, starred: boolean): Promise<void> {
    const client = createLeetCodeClient();
    const operation = starred ? "addQuestionToFavorite" : "removeQuestionFromFavorite";
    try {
        if (problem.app !== client.app) {
            throw new Error("The LeetCode site changed before updating favorites.");
        }
        const { favorites } = await client.request<FavoritesResponse>("/list/api/questions", { requireAuth: true });
        const favorite = favorites.private_favorites.find(({ name }) => name === "Favorite");
        if (!favorite) {
            throw new Error("LeetCode did not return the default favorite list.");
        }
        const data = await client.graphql<Record<typeof operation, { ok: boolean; error?: string }>>(`
            mutation ${operation}($favoriteIdHash: String!, $questionId: String!) {
                ${operation}(favoriteIdHash: $favoriteIdHash, questionId: $questionId) { ok error }
            }
        `, { favoriteIdHash: favorite.id_hash, questionId: problem.questionId }, {
            referer: `/problems/${problem.slug}/description/`,
            requireAuth: true,
        });
        if (!data[operation]?.ok) {
            throw new Error(data[operation]?.error || "LeetCode could not update the default favorite list.");
        }
        if (client.isCurrent()) {
            problemCatalog.setFavorite(problem.id, starred);
        }
    } catch (error) {
        outputChannel.appendLine(String(error));
        const action = starred ? "add the problem to" : "remove the problem from";
        await promptForOpenOutputChannel(`Failed to ${action} favorites. Please open the output channel for details.`, DialogType.error);
    }
}
