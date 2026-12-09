/*
 * Copyright © 2026 Commonwealth Scientific and Industrial Research Organisation
 * (CSIRO) ABN 41 687 119 230. Licensed under the Apache License, Version 2.0.
 */

import { readFile } from 'node:fs/promises';
import type { DocumentAnalysis } from '../analysis/document-analysis.js';
import type { ExpressionSite, QuestionnaireDocument } from '../analysis/expression-site.js';
import { describeError, LintFailure } from '../failure.js';
import { documentsIn } from './documents.js';
import type { InputFile } from './paths.js';

// A Questionnaire and the file it was read from, which rules never see.
export interface InputDocument {
  input: InputFile;
  document: QuestionnaireDocument;
}

// An input document with the expression sites found in it, and core's analysis of them.
export interface AnalysedDocument extends InputDocument {
  sites: readonly ExpressionSite[];
  analysis: DocumentAnalysis;
}

export interface ReadResult {
  documents: InputDocument[];
  // Every file read, in order, whether or not it holds a Questionnaire: the run's selected files.
  inputFiles: InputFile[];
  // read: every parsed file; skipped: parsed files with neither a Questionnaire nor a Bundle.
  fileCounts: { read: number; skipped: number };
}

async function parseFile(file: InputFile): Promise<unknown> {
  let text: string;
  try {
    text = await readFile(file.path, 'utf8');
  } catch (error) {
    throw new LintFailure({
      code: 'INPUT_UNREADABLE',
      path: file.display,
      message: `cannot read input ${file.display}: ${describeError(error)}`,
      help: 'check the permissions of the input file',
    });
  }
  try {
    // Tolerate a byte order mark, which JSON.parse rejects.
    return JSON.parse(text.startsWith('﻿') ? text.slice(1) : text) as unknown;
  } catch (error) {
    throw new LintFailure({
      code: 'INPUT_INVALID_JSON',
      path: file.display,
      message: `input ${file.display} is not valid JSON: ${describeError(error)}`,
      help: 'regenerate the file with sushi',
    });
  }
}

export async function readInputs(files: readonly InputFile[]): Promise<ReadResult> {
  const documents: InputDocument[] = [];
  let skipped = 0;
  for (const file of files) {
    const documentsOfFile = documentsIn(await parseFile(file), file.display);
    if (documentsOfFile === 'skipped') skipped++;
    else documents.push(...documentsOfFile.map((document) => ({ input: file, document })));
  }
  return { documents, inputFiles: [...files], fileCounts: { read: files.length, skipped } };
}
