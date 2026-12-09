/*
 * Copyright © 2026 Commonwealth Scientific and Industrial Research Organisation
 * (CSIRO) ABN 41 687 119 230. Licensed under the Apache License, Version 2.0.
 */

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { sha256Hex } from '../src/sha256.js';

const nodeSha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

describe('sha256Hex', () => {
  it('gives the FIPS 180-4 test vectors', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('equals node:crypto at every length around the block and padding boundaries', () => {
    for (let length = 0; length <= 200; length++) {
      const text = 'x'.repeat(length);
      expect(sha256Hex(text), `length ${String(length)}`).toBe(nodeSha256(text));
    }
  });

  it('hashes the UTF-8 bytes of non-ASCII text, as node:crypto does', () => {
    for (const text of ['é', '€', '𝔉HIR', 'ünïcödé '.repeat(40), '\u0000￿']) {
      expect(sha256Hex(text)).toBe(nodeSha256(text));
    }
  });

  it('equals node:crypto on a long input', () => {
    const text = JSON.stringify(Array.from({ length: 5000 }, (_, index) => [index, 'sdc']));
    expect(sha256Hex(text)).toBe(nodeSha256(text));
  });
});
