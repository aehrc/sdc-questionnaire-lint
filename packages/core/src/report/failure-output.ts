/*
 * Copyright © 2026 Commonwealth Scientific and Industrial Research Organisation
 * (CSIRO) ABN 41 687 119 230. Licensed under the Apache License, Version 2.0.
 */

// A failed run as the CLI writes it. Kept apart from failure.ts, which every stage imports, so
// that LintFailure does not pull the reporters, and their Node APIs, into lintResource().
import pkg from '../../package.json' with { type: 'json' };
import type { LintFailure, OutputFormat } from '../failure.js';
import { formatGithubFailure, formatGithubFailureSummary } from './github.js';
import { formatJsonReport } from './json.js';
import { formatSarifFailure } from './sarif.js';
import type { FailedReport, FailureRecord } from './types.js';

export function renderFailureText(failure: LintFailure): string {
  return `error: ${failure.message}\nhelp: ${failure.help}\n`;
}

function failureRecord(failure: LintFailure): FailureRecord {
  return {
    code: failure.code,
    ...(failure.path === undefined ? {} : { path: failure.path }),
    ...(failure.ruleId === undefined ? {} : { ruleId: failure.ruleId }),
    ...(failure.plugin === undefined ? {} : { plugin: failure.plugin }),
    message: failure.message,
    help: failure.help,
  };
}

// The failed report document. It never carries run, findings or summary.
export function renderFailureJson(failure: LintFailure): string {
  const document: FailedReport = {
    schemaVersion: 1,
    status: 'failed',
    failure: failureRecord(failure),
  };
  return formatJsonReport(document);
}

// What a failure writes besides the error and help on stderr: a document on stdout, except in
// text, and for github a job summary section.
export interface FailureOutput {
  stdout?: string;
  summary?: string;
}

// cwd is the working directory report paths are relative to, which a SARIF log names.
export function renderFailureOutput(
  format: OutputFormat,
  failure: LintFailure,
  cwd: string,
): FailureOutput {
  switch (format) {
    case 'text':
      return {};
    case 'json':
      return { stdout: renderFailureJson(failure) };
    case 'github': {
      const record = failureRecord(failure);
      return { stdout: formatGithubFailure(record), summary: formatGithubFailureSummary(record) };
    }
    case 'sarif':
      return { stdout: formatSarifFailure(failureRecord(failure), pkg.version, cwd) };
  }
}
