/*
 * Copyright © 2026 Commonwealth Scientific and Industrial Research Organisation
 * (CSIRO) ABN 41 687 119 230. Licensed under the Apache License, Version 2.0.
 */

import pkg from '../package.json' with { type: 'json' };
import { analyseDocument } from './analysis/document-analysis.js';
import { findExpressionSites } from './analysis/expression-sites.js';
import type { LoadedConfig } from './config/load.js';
import type { LintConfig } from './config/types.js';
import { validateConfig } from './config/validate.js';
import { LintFailure } from './failure.js';
import { documentsIn } from './inputs/documents.js';
import type { AnalysedDocument } from './inputs/read.js';
import { incompleteSites } from './plugins/builtin.js';
import { resolveRuleSet } from './plugins/rule-set.js';
import { summarizeExpressionCoverage } from './report/expression-coverage.js';
import { buildSummary } from './report/summary.js';
import type { CompletedReport } from './report/types.js';
import { suppliedHostVariables } from './run/host-variables.js';
import { runRules } from './run/rules.js';

export interface LintResourceOptions {
  // The file the resource came from, as findings and fingerprints name it. Default:
  // questionnaire.json.
  file?: string;
  // A config, as an .mjs config would export it: plugins are objects. files and source do not
  // apply, and suppress entries are not assessed.
  config?: LintConfig;
}

// The display name of a config given as an object, in failures and the report's summary.
const configDisplay = 'object';

// Lints a Questionnaire, or every Questionnaire in a Bundle, given as parsed JSON. It runs the
// same analysis and rules as lint(), with no file system access, so it also runs in a browser:
// there is no config discovery, no FSH source mapping (every finding is source-unavailable) and
// no suppression. Synchronous; throws a LintFailure for a run that cannot complete.
export function lintResource(
  resource: unknown,
  options: LintResourceOptions = {},
): CompletedReport {
  const file = options.file ?? 'questionnaire.json';
  const loaded: LoadedConfig | null =
    options.config === undefined
      ? null
      : {
          path: configDisplay,
          dir: '',
          display: configDisplay,
          format: 'mjs',
          config: validateConfig(options.config, { display: configDisplay, format: 'mjs' }),
        };
  const ruleSet = resolveRuleSet(loaded);
  const documents = documentsIn(resource, file);
  if (documents === 'skipped' || documents.length === 0) {
    throw new LintFailure({
      code: 'NO_QUESTIONNAIRES',
      path: file,
      message: `no Questionnaires found in ${file}`,
      help: 'pass a Questionnaire, or a Bundle with a Questionnaire entry',
    });
  }
  const input = { path: file, display: file, baseRelative: file };
  const configNames = loaded?.config.hostVariables ?? [];
  // As in lint(), every document is analysed before any rule runs.
  const analysedDocuments: AnalysedDocument[] = documents.map((document) => {
    const hostVariables = [
      ...configNames,
      ...ruleSet.hostVariableHooks.flatMap((hook) => suppliedHostVariables(hook, document)),
    ];
    const sites = findExpressionSites(document);
    return { input, document, sites, analysis: analyseDocument(document, sites, hostVariables) };
  });
  const findings = analysedDocuments.flatMap((doc) => runRules(doc, ruleSet.rules));

  return {
    schemaVersion: 1,
    status: 'completed',
    run: {
      tool: { name: 'sdc-questionnaire-lint', version: pkg.version },
      plugins: ruleSet.pluginVersions,
      compat: ruleSet.compat,
      selection: 'targeted',
    },
    findings,
    summary: buildSummary({
      findings,
      files: { read: 1, skipped: 0 },
      questionnaires: documents.length,
      expressions: summarizeExpressionCoverage(
        analysedDocuments.flatMap(({ sites }) => sites),
        incompleteSites(analysedDocuments, ruleSet.rules),
      ),
      suppressedFindings: 0,
      suppressions: { applied: 0, stale: 0, notAssessed: loaded?.config.suppress?.length ?? 0 },
      config: loaded?.display ?? null,
      fshSources: [],
      fshSourceLookup: 'omitted',
    }),
  };
}
