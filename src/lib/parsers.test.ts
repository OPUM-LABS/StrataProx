// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { formatVlanId, parseVlanId, zodParser } from './parsers.ts';

describe('parseVlanId', () => {
  it.each([
    ['', null],
    ['  ', null],
    ['untagged', null],
    ['1', 1],
    [' 4094 ', 4094],
  ])('accepts %j', (input, expected) =>
    expect(parseVlanId(input)).toEqual({ ok: true, value: expected }),
  );

  it.each(['0', '4095', 'abc', '1.5', '-3'])('rejects %j', (input) =>
    expect(parseVlanId(input).ok).toBe(false),
  );

  it('formats untagged as empty', () => {
    expect(formatVlanId(null)).toBe('');
    expect(formatVlanId(20)).toBe('20');
  });
});

describe('zodParser', () => {
  const parse = zodParser(z.ipv4({ error: 'Enter an IPv4 address' }));
  it('trims and validates', () => {
    expect(parse(' 10.0.0.1 ')).toEqual({ ok: true, value: '10.0.0.1' });
    expect(parse('10.0.0')).toEqual({ ok: false, error: 'Enter an IPv4 address' });
  });
});
