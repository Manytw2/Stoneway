// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import * as vscode from "vscode";
import { problemCatalog } from "../problems/problemCatalog";
import { SortingStrategy } from "../shared";
import { getSortingStrategy, getWorkspaceConfiguration } from "../utils/settingUtils";

const SORT_ORDER = [SortingStrategy.None, SortingStrategy.AcceptanceRateAsc, SortingStrategy.AcceptanceRateDesc];

export async function sortProblems(): Promise<void> {
    const currentStrategy = getSortingStrategy();
    const picks = SORT_ORDER.map((strategy) => ({
        label: `${currentStrategy === strategy ? "$(check)" : "    "} ${strategy}`,
        value: strategy,
    }));
    const choice = await vscode.window.showQuickPick(picks);
    if (!choice || choice.value === currentStrategy) {
        return;
    }
    await getWorkspaceConfiguration().update("problems.sortStrategy", choice.value, true);
    await problemCatalog.refresh();
}
