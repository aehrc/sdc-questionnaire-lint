/*
 * Copyright © 2026 Commonwealth Scientific and Industrial Research Organisation
 * (CSIRO) ABN 41 687 119 230. Licensed under the Apache License, Version 2.0.
 */

import type { PackageVersion } from './report/types.js';

// The formats lint writes to stdout.
export type OutputFormat = 'text' | 'json' | 'github' | 'sarif';

// Codes are stable and never reused for another cause (report-format.md § Failures).
export type FailureCode =
  | 'USAGE_ERROR'
  | 'CONFIG_INVALID'
  | 'INPUT_NOT_FOUND'
  | 'INPUT_PATTERN_UNMATCHED'
  | 'INPUT_UNREADABLE'
  | 'INPUT_INVALID_JSON'
  | 'NO_QUESTIONNAIRES'
  | 'RULE_CRASH'
  | 'PLUGIN_CRASH'
  | 'INTERNAL_ERROR';

interface FailureFields {
  message: string;
  help: string;
  path?: string;
  ruleId?: string;
  plugin?: PackageVersion;
}

// A rule crash must name its rule, and a plugin crash its plugin and file, so the type requires
// them for those codes only.
export type LintFailureInit =
  | (FailureFields & { code: Exclude<FailureCode, 'RULE_CRASH' | 'PLUGIN_CRASH'> })
  | (FailureFields & { code: 'RULE_CRASH'; ruleId: string })
  | (FailureFields & { code: 'PLUGIN_CRASH'; plugin: PackageVersion; path: string });

// A handled failure: the run stops, exits 2 and reports no findings.
export class LintFailure extends Error {
  override readonly name = 'LintFailure';
  readonly code: FailureCode;
  readonly help: string;
  readonly path?: string;
  readonly ruleId?: string;
  readonly plugin?: PackageVersion;

  constructor(init: LintFailureInit) {
    if (init.code === 'RULE_CRASH' && !init.ruleId) {
      throw new TypeError('A RULE_CRASH failure requires a ruleId');
    }
    // Typed as required, but an untyped caller may still omit them.
    if (init.code === 'PLUGIN_CRASH' && (!(init.plugin as unknown) || !init.path)) {
      throw new TypeError('A PLUGIN_CRASH failure requires a plugin and a path');
    }
    super(init.message);
    this.code = init.code;
    this.help = init.help;
    if (init.path !== undefined) this.path = init.path;
    if (init.ruleId !== undefined) this.ruleId = init.ruleId;
    if (init.plugin !== undefined) this.plugin = { ...init.plugin };
  }
}

// The message of a caught value, for failures that quote it. Never a stack trace.
export function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// A caught value as a failure to report: a LintFailure as is, anything else as INTERNAL_ERROR.
export function asLintFailure(error: unknown): LintFailure {
  if (error instanceof LintFailure) return error;
  return new LintFailure({
    code: 'INTERNAL_ERROR',
    message: `unexpected error: ${describeError(error)}`,
    help: 'this is a bug in sdc-questionnaire-lint; report it with the command you ran',
  });
}
