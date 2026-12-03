import * as vscode from "vscode";
import type { LeetCodeApp, PracticeCase, PracticeProblem } from "../../shared";

export class PracticeSession implements vscode.Disposable {
    public browsedProblem?: PracticeProblem;
    private readonly problems = new Map<string, PracticeProblem>();
    private readonly selectedCases = new Map<string, number>();
    private readonly changed = new vscode.EventEmitter<void>();
    public readonly onDidChange = this.changed.event;

    public browse(problem: PracticeProblem): void {
        this.browsedProblem = problem;
        this.remember(problem);
    }

    public remember(problem: PracticeProblem): void {
        this.problems.set(this.key(problem.app, problem.id), problem);
        this.changed.fire();
    }

    public getProblem(app: LeetCodeApp, id: string): PracticeProblem | undefined {
        return this.problems.get(this.key(app, id));
    }

    public selectCase(app: LeetCodeApp, id: string, index?: number): void {
        const key = this.key(app, id);
        if (index === undefined) {
            this.selectedCases.delete(key);
        } else if (Number.isInteger(index) && this.getProblem(app, id)?.cases[index]) {
            this.selectedCases.set(key, index);
        }
        this.changed.fire();
    }

    public selectedCaseIndex(app: LeetCodeApp, id: string): number | undefined {
        return this.selectedCases.get(this.key(app, id));
    }

    public selectedCase(app: LeetCodeApp, id: string): PracticeCase | undefined {
        const index = this.selectedCaseIndex(app, id);
        return index === undefined ? undefined : this.getProblem(app, id)?.cases[index];
    }

    public dispose(): void {
        this.changed.dispose();
    }

    private key(app: LeetCodeApp, id: string): string {
        return `${app}/${id}`;
    }
}
