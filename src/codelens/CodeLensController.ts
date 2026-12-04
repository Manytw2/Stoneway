// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import { ConfigurationChangeEvent, Disposable, languages, workspace } from "vscode";
import { problemCatalog } from "../problems/problemCatalog";
import { hasStarShortcut } from "../utils/settingUtils";
import { customCodeLensProvider, CustomCodeLensProvider } from "./CustomCodeLensProvider";

export class CodeLensController implements Disposable {
    private internalProvider: CustomCodeLensProvider;
    private registeredProvider: Disposable | undefined;
    private readonly subscriptions: Disposable;

    constructor() {
        this.internalProvider = customCodeLensProvider;

        this.subscriptions = Disposable.from(
            workspace.onDidChangeConfiguration((event: ConfigurationChangeEvent) => {
                if (event.affectsConfiguration("stoneway.editor.shortcuts") || (hasStarShortcut() && event.affectsConfiguration("stoneway.endpoint"))) {
                    this.internalProvider.refresh();
                }
            }),
            problemCatalog.onDidChange(() => {
                if (hasStarShortcut()) {
                    this.internalProvider.refresh();
                }
            }),
        );

        this.registeredProvider = languages.registerCodeLensProvider({ scheme: "file" }, this.internalProvider);
    }

    public dispose(): void {
        if (this.registeredProvider) {
            this.registeredProvider.dispose();
        }
        this.subscriptions.dispose();
    }
}
