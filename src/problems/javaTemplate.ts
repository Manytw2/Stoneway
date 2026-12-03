import { createLeetCodeClient, isAuthenticationError, LeetCodeClient } from "../client/httpClient";
import { LeetCodeApp } from "../shared";
import { getLeetCodeApp, shouldUseEndpointTranslation } from "../utils/settingUtils";
import { checkProblemSite, clearProblemRequests, loadQuestionById } from "./problemDetails";
import { formatSolutionTemplate } from "./solutionTemplate";

export type JavaTemplateLoader = {
    loadJavaTemplate(app: LeetCodeApp, id: string): Promise<string>;
};

const javaTemplates = new Map<string, { client: LeetCodeClient; request: Promise<string> }>();

export function clearProblemDataCache(): void {
    clearProblemRequests();
    javaTemplates.clear();
}

export function createJavaTemplate(ready: Promise<void> = Promise.resolve()): JavaTemplateLoader {
    async function loadJavaTemplate(app: LeetCodeApp, id: string): Promise<string> {
        checkProblemSite(app, getLeetCodeApp());
        await ready;
        checkProblemSite(app, getLeetCodeApp());
        const client = createLeetCodeClient();
        const translate = shouldUseEndpointTranslation();
        const key = `${app}/${id}/${translate}`;
        const existing = javaTemplates.get(key);
        if (existing?.client.isCurrent()) {
            return existing.request;
        }
        const request = loadQuestionById(client, id)
            .then((question) => formatSolutionTemplate(client, question, "java", false, translate))
            .catch((error) => {
                if (javaTemplates.get(key)?.request === request) {
                    javaTemplates.delete(key);
                }
                if (isAuthenticationError(error)) {
                    throw new Error("登录会话失效，请重新登录后重试。");
                }
                throw error;
            });
        javaTemplates.set(key, { client, request });
        return request;
    }

    return { loadJavaTemplate };
}
