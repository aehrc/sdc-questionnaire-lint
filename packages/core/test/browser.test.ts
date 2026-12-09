/*
 * Copyright © 2026 Commonwealth Scientific and Industrial Research Organisation
 * (CSIRO) ABN 41 687 119 230. Licensed under the Apache License, Version 2.0.
 */

import { readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import pkg from '../package.json' with { type: 'json' };
import * as browser from '../src/browser.js';
import * as index from '../src/index.js';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));

// The module specifiers of the static and dynamic imports and re-exports in built ESM.
const specifierPattern =
  /(?:^|[\n;])\s*(?:import|export)\s*(?:[^'";]*?\sfrom\s*)?['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;

// Every package and built-in module the built file reaches through relative imports.
function reachedModules(entry: string): Set<string> {
  const seen = new Set<string>();
  const modules = new Set<string>();
  const visit = (file: string): void => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const match of readFileSync(file, 'utf8').matchAll(specifierPattern)) {
      const specifier = match[1] ?? match[2] ?? '';
      if (specifier.startsWith('.')) visit(path.resolve(path.dirname(file), specifier));
      else modules.add(specifier);
    }
  };
  visit(path.join(dist, entry));
  return modules;
}

describe('the browser entry', () => {
  // The global setup builds core first.
  it('reaches no Node built-in module, only fhirpath', () => {
    const modules = reachedModules('browser.js');
    const builtins = [...modules].filter(
      (module) => module.startsWith('node:') || builtinModules.includes(module),
    );
    expect(builtins).toEqual([]);
    expect([...modules]).toEqual(['fhirpath']);
  });

  it('is the package export under the browser condition', () => {
    expect(pkg.exports['.'].browser).toEqual({
      types: './dist/browser.d.ts',
      import: './dist/browser.js',
    });
  });

  it('exports everything index.ts does except lint()', () => {
    expect(Object.keys(browser).sort()).toEqual(
      Object.keys(index)
        .filter((name) => name !== 'lint')
        .sort(),
    );
  });
});
