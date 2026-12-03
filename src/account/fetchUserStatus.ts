import type { UserDataType } from "./authStore";
import type { LeetCodeClient } from "../client/httpClient";

const graphqlStr = `
    query globalData {
        userStatus {
            isPremium
            isVerified
            username
            avatar
            isSignedIn
        }
    }
`;

export async function fetchUserStatus(client: LeetCodeClient): Promise<UserDataType> {
    const { userStatus } = await client.graphql<{ userStatus: UserDataType }>(graphqlStr, {}, { requireAuth: true });
    return userStatus;
}
