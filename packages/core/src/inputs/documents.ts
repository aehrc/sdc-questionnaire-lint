/*
 * Copyright © 2026 Commonwealth Scientific and Industrial Research Organisation
 * (CSIRO) ABN 41 687 119 230. Licensed under the Apache License, Version 2.0.
 */

import type { LocalResource, QuestionnaireDocument } from '../analysis/expression-site.js';
import { isObject } from '../object.js';

// The documents of parsed JSON, which file names in findings. A Questionnaire is one document; a
// Bundle gives one per Questionnaire entry, with every entry resource kept as a local reference
// target. Any other JSON is skipped.
export function documentsIn(json: unknown, file: string): QuestionnaireDocument[] | 'skipped' {
  if (!isObject(json)) return 'skipped';
  if (json.resourceType === 'Questionnaire') {
    return [{ file, resource: json, resourcePointer: '', localResources: [] }];
  }
  if (json.resourceType !== 'Bundle') return 'skipped';

  const entries = Array.isArray(json.entry) ? (json.entry as unknown[]) : [];
  const localResources: LocalResource[] = [];
  entries.forEach((entry, index) => {
    if (isObject(entry) && isObject(entry.resource)) {
      localResources.push({
        pointer: `/entry/${String(index)}/resource`,
        resource: entry.resource,
      });
    }
  });
  // A Bundle without a Questionnaire is read, but not counted as skipped.
  return localResources
    .filter(({ resource }) => resource.resourceType === 'Questionnaire')
    .map(({ pointer, resource }) => ({ file, resource, resourcePointer: pointer, localResources }));
}
