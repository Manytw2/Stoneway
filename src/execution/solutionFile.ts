// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import * as path from "path";
import type { TextDocument } from "vscode";
import type { LeetCodeApp } from "../shared";
import { getNodeIdFromText, readLeetCodeHeader } from "./leetcodeHeader";
import type { PracticeFile } from "./types";

export function readSolutionFile(document: TextDocument, currentApp: LeetCodeApp): PracticeFile | undefined {
    const text = document.getText();
    const header = readLeetCodeHeader(text);
    const problemId = header?.id ?? getNodeIdFromText(document.fileName, text);
    if (!header && !/^\d+$/.test(problemId)) {
        return undefined;
    }
    return {
        uri: document.uri.toString(),
        name: path.basename(document.fileName),
        problemId,
        app: header?.app ?? currentApp,
    };
}
