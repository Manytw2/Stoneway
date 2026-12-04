import * as vscode from "vscode";
import type { JavaTemplateLoader } from "../problems/javaTemplate";
import type { ProblemDetailsLoader } from "../problems/problemDetails";
import type { LeetCodeApp, PracticeProblem } from "../shared";
import { annotationHeader, annotationScenario, AnnotationEdit, planAnnotation } from "./annotationEdit";

const selector = { language: "java", scheme: "file" };
const command = "stoneway.annotateProblem";
const testOutsideImports = "范围外的导入可用 Test 验证。";
type ProblemIdentity = { app: LeetCodeApp; id: string };

type AnnotationDependencies = Pick<ProblemDetailsLoader, "loadId"> & JavaTemplateLoader & {
    getBrowsedProblem(): ProblemIdentity | undefined;
    getProblem(app: LeetCodeApp, id: string): PracticeProblem | undefined;
    refreshCodeLenses(): void;
};

function editRange(document: vscode.TextDocument, edit: AnnotationEdit): vscode.Range {
    return new vscode.Range(document.positionAt(edit.start), document.positionAt(edit.end));
}

export function registerProblemAnnotation(context: vscode.ExtensionContext, dependencies: AnnotationDependencies): void {
    const identity = (text: string): ProblemIdentity | undefined => {
        const bound = annotationHeader(text);
        return bound ? (bound.lang === "java" ? bound : undefined) : dependencies.getBrowsedProblem();
    };
    const resolve = async (target: ProblemIdentity, text: string) => {
        const [problem, template] = await Promise.all([
            dependencies.getProblem(target.app, target.id) ?? dependencies.loadId(target.app, target.id),
            dependencies.loadJavaTemplate(target.app, target.id).catch(() => undefined),
        ]);
        return planAnnotation(text, problem, template);
    };
    const unchanged = (document: vscode.TextDocument, version: number, target: ProblemIdentity): boolean => {
        const current = identity(document.getText());
        return document.version === version && current?.app === target.app && current.id === target.id;
    };

    context.subscriptions.push(vscode.commands.registerCommand(command, async (uri?: vscode.Uri, offered?: ProblemIdentity) => {
        const matchesUri = (candidate?: vscode.TextEditor): candidate is vscode.TextEditor =>
            Boolean(candidate && uri && candidate.document.uri.toString() === uri.toString());
        const editor = uri
            ? (matchesUri(vscode.window.activeTextEditor) ? vscode.window.activeTextEditor : undefined)
                ?? vscode.window.visibleTextEditors.find(matchesUri)
                ?? await vscode.window.showTextDocument(uri)
            : vscode.window.activeTextEditor;
        if (!editor || editor.document.languageId !== "java" || editor.document.uri.scheme !== "file") {
            void vscode.window.showInformationMessage("请先打开要补齐题目注释的 Java 文件。");
            return;
        }
        const document = editor.document;
        const original = document.getText();
        const version = document.version;
        const target = identity(original);
        if (!target) {
            void vscode.window.showInformationMessage("请先在题库确认这份 Java 文件对应的题目。");
            return;
        }
        if (offered && (offered.app !== target.app || offered.id !== target.id)) {
            void vscode.window.showInformationMessage("当前题目已变化，请重新选择补齐题目注释。");
            return;
        }
        try {
            const plan = await resolve(target, original);
            if (!unchanged(document, version, target)) { return; }
            if (!plan.choices.length) {
                void vscode.window.showWarningMessage(plan.reason ?? "无法确认这道题的提交范围。");
                return;
            }
            let choice = plan.choices[0];
            if (plan.choices.length > 1 || (choice.unverifiedImports && !choice.preservesRange)) {
                const choices = plan.choices.map((candidate) => {
                    const range = candidate.range!;
                    return { label: `第 ${document.positionAt(range.start).line + 1}–${document.positionAt(range.end).line + 1} 行`,
                        description: candidate.entry,
                        detail: candidate.unverifiedImports && `范围外的导入，待 Test 验证 · ${candidate.unverifiedImports.join(" ")}`,
                        candidate };
                });
                const selected = await vscode.window.showQuickPick(choices, { placeHolder: "选择要发送给力扣的代码范围" });
                if (!selected || !unchanged(document, version, target)) { return; }
                choice = selected.candidate;
            }
            if (choice.edits.length) {
                const edit = new vscode.WorkspaceEdit();
                for (const change of choice.edits) { edit.replace(document.uri, editRange(document, change), change.text); }
                if (!await vscode.workspace.applyEdit(edit)) { return; }
                dependencies.refreshCodeLenses();
            }
            if (choice.empty) {
                const line = document.getText().split(/\r?\n/).findIndex((text) => text.includes("@lc code=start"));
                const cursor = new vscode.Position(line + 1, 0);
                if (vscode.window.activeTextEditor?.document === document) { editor.selection = new vscode.Selection(cursor, cursor); }
            } else if (choice.unverifiedImports) {
                const message = choice.preservesRange ? "已保留现有提交标记。" : "已添加提交标记。";
                void vscode.window.showInformationMessage(message + testOutsideImports);
            } else if (!choice.edits.length) {
                void vscode.window.showInformationMessage(`第 ${target.id} 题的题目注释和提交范围已齐全。`);
            }
        } catch (error) {
            void vscode.window.showWarningMessage(error.message);
        }
    }));

    context.subscriptions.push(vscode.languages.registerCodeActionsProvider(selector, {
        provideCodeActions(document) {
            const text = document.getText();
            const target = identity(text);
            if (!target) { return []; }
            const scenario = annotationScenario(text);
            if (scenario !== "empty" && scenario !== "code") { return []; }
            const title = scenario === "empty"
                ? `初始化力扣题目模板 · #${target.id}`
                : `补齐力扣题目注释 · #${target.id}`;
            const action = new vscode.CodeAction(title, vscode.CodeActionKind.RefactorRewrite);
            action.command = { command, title, arguments: [document.uri, { app: target.app, id: target.id }] };
            return [action];
        },
    }, { providedCodeActionKinds: [vscode.CodeActionKind.RefactorRewrite] }));
}
