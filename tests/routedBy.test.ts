import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (name: string) => readFileSync(`src/components/wizard/${name}.tsx`, 'utf8');

describe('who routes the networks', () => {
  it('is asked in one place: the table', () => {
    // The kinds are in the list of a network, for this one or for all of them …
    expect(read('RoutedBy')).toMatch(/t\.this[\s\S]*t\.all/);
    // … and no more beside it.
    expect(read('RouterQuestion')).not.toMatch(/setRouter\([^)]*kind/);
    expect(read('RouterQuestion')).not.toContain('router-');
  });
  it('a link to it leads somewhere, whatever routes', () => {
    expect(read('RouterQuestion')).toContain('field="network.router"');
    expect(read('NetworksSection')).toContain("'data-field': 'network.router'");
  });
});
