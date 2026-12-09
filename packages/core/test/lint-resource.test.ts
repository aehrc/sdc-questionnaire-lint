/*
 * Copyright © 2026 Commonwealth Scientific and Industrial Research Organisation
 * (CSIRO) ABN 41 687 119 230. Licensed under the Apache License, Version 2.0.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  type Finding,
  lint,
  type LintConfig,
  LintFailure,
  type LintPlugin,
  lintResource,
} from '../src/index.js';
import { expectValidReport } from './support/report.js';
import { coreCases } from './support/cases.js';

const calculated = (expression: string) => ({
  url: 'http://hl7.org/fhir/uv/sdc/StructureDefinition/sdc-questionnaire-calculatedExpression',
  valueExpression: { language: 'text/fhirpath', expression },
});

const questionnaire = (expression: string, id = 'A') => ({
  resourceType: 'Questionnaire',
  id,
  status: 'draft',
  item: [{ linkId: 'a', type: 'string', extension: [calculated(expression)] }],
});

// A finding, and its related locations, without the source locations lintResource() never maps.
function withoutSource(finding: Finding): unknown {
  const strip = (location: object): object =>
    Object.fromEntries(Object.entries(location).filter(([key]) => key !== 'sourceLocation'));
  if (finding.kind !== 'questionnaire') return finding;
  return {
    ...strip(finding),
    ...(finding.relatedLocations === undefined
      ? {}
      : { relatedLocations: finding.relatedLocations.map(strip) }),
  };
}

describe('lintResource', () => {
  it('returns a valid completed report for a Questionnaire', () => {
    const report = lintResource(questionnaire('%nope.fist()'));
    expectValidReport(report);
    expect(report).toMatchObject({
      status: 'completed',
      run: { plugins: [{ name: 'sdc' }], compat: {}, selection: 'targeted' },
      summary: {
        files: { read: 1, skipped: 0 },
        questionnaires: 1,
        expressions: { analysed: 1, unchecked: 0 },
        errors: 2,
        config: null,
        fshSources: [],
        fshSourceLookup: 'omitted',
      },
    });
    expect(report.findings.map(({ ruleId }) => ruleId)).toEqual([
      'sdc/undefined-variable',
      'sdc/unknown-function',
    ]);
    expect(report.findings[0]).toMatchObject({
      jsonLocation: { file: 'questionnaire.json' },
      sourceLocation: { status: 'unmapped', reason: 'source-unavailable' },
    });
  });

  it('lints every Questionnaire of a Bundle, under the file it is given', () => {
    const bundle = {
      resourceType: 'Bundle',
      type: 'collection',
      entry: [
        { resource: questionnaire('a.fist()', 'A') },
        { resource: { resourceType: 'Patient', id: 'p' } },
        { resource: questionnaire('b.firt()', 'B') },
      ],
    };
    const report = lintResource(bundle, { file: 'forms/bundle.json' });
    expect(report.summary.questionnaires).toBe(2);
    expect(
      report.findings.map((finding) =>
        finding.kind === 'questionnaire'
          ? `${finding.jsonLocation.file} ${String(finding.jsonLocation.resource.id)}`
          : finding.kind,
      ),
    ).toEqual(['forms/bundle.json A', 'forms/bundle.json B']);
  });

  it('applies a config object: rule settings, host variables and plugin objects', () => {
    const plugin: LintPlugin = {
      meta: { name: 'demo', version: '1.0.0' },
      rules: {},
      hostVariables: () => ['fromPlugin'],
    };
    const config: LintConfig = {
      hostVariables: ['fromConfig'],
      rules: { 'sdc/unknown-function': 'warning' },
      plugins: [plugin],
    };
    const report = lintResource(questionnaire('%fromConfig | %fromPlugin.fist()'), { config });
    expect(report.findings.map(({ ruleId, severity }) => `${ruleId} ${severity}`)).toEqual([
      'sdc/unknown-function warning',
    ]);
    expect(report.run.plugins.map(({ name }) => name)).toEqual(['demo', 'sdc']);
    expect(report.summary.config).toBe('object');
  });

  it('counts suppress entries as not assessed', () => {
    const config: LintConfig = {
      suppress: [
        { rule: 'sdc/unknown-function', file: 'questionnaire.json', linkId: 'a', reason: 'x' },
      ],
    };
    const report = lintResource(questionnaire('a.fist()'), { config });
    expect(report.findings).toHaveLength(1);
    expect(report.summary.suppressions).toEqual({ applied: 0, stale: 0, notAssessed: 1 });
  });

  it('throws CONFIG_INVALID for an invalid config object', () => {
    expect(() =>
      lintResource(questionnaire('a'), { config: { rules: { 'sdc/nope': 'error' } } }),
    ).toThrow(expect.objectContaining({ code: 'CONFIG_INVALID' }));
  });

  it('throws NO_QUESTIONNAIRES for a resource that holds none', () => {
    for (const resource of [
      { resourceType: 'Patient' },
      { resourceType: 'Bundle' },
      'text',
      null,
    ]) {
      let thrown: unknown;
      try {
        lintResource(resource);
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(LintFailure);
      expect(thrown).toMatchObject({ code: 'NO_QUESTIONNAIRES', path: 'questionnaire.json' });
    }
  });
});

// Every core lint case without suppressions, linted from its compiled JSON by both entries: the
// findings, fingerprints included, are the same apart from the source locations lint() maps.
describe('lintResource and lint() on the core lint cases', () => {
  let cwd: string;
  // SUSHI compiles every case once.
  beforeAll(() => {
    cwd = coreCases.compile();
  }, 300_000);

  for (const lintCase of coreCases.cases.filter(({ config }) => config.suppress === undefined)) {
    it(lintCase.name, async () => {
      const file = `fsh-generated/resources/Questionnaire-${lintCase.config.instance}.json`;
      const { hostVariables, rules } = lintCase.config;
      const config: LintConfig | undefined =
        hostVariables === undefined && rules === undefined
          ? undefined
          : {
              ...(hostVariables === undefined ? {} : { hostVariables }),
              ...(rules === undefined ? {} : { rules: rules as NonNullable<LintConfig['rules']> }),
            };
      const resource = JSON.parse(readFileSync(path.join(cwd, file), 'utf8')) as unknown;
      const fromObject = lintResource(resource, {
        file,
        ...(config === undefined ? {} : { config }),
      });

      // lint() reads the same settings from the case's own config file.
      const configPath =
        config === undefined ? undefined : `lint-config-${lintCase.config.instance}.mjs`;
      const fromFile = await lint({
        cwd,
        paths: [file],
        ...(configPath === undefined ? {} : { configPath }),
      });
      expect(fromObject.findings.map(withoutSource)).toEqual(fromFile.findings.map(withoutSource));
      expect(fromObject.summary.expressions).toEqual(fromFile.summary.expressions);
    });
  }
});
