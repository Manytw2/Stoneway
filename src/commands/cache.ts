// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import { problemCatalog } from "../problems/problemCatalog";
import { clearProblemDataCache } from "../problems/javaTemplate";

export function deleteCache(): void {
    clearProblemDataCache();
    problemCatalog.clear();
}
