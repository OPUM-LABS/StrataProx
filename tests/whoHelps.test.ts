// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { buildReport } from '../src/engine/report/build.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { sharedProject } from '../src/lib/shareLink.ts';
import { withoutNotes } from '../src/lib/withoutNotes.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import { REPORT_LEVELS, type ReportLevel } from '../src/model/schema.ts';

const withHelp = () => {
  const p = createDefaultProject(new Date('2026-12-27T00:00:00Z'));
  p.config.report.help = {
    people: { responsible: { name: 'Nina Muster', phone: '+41 00 000 00 01' } },
    others: [
      { role: 'Internet provider', name: '', phone: '0800 000 000' },
      { role: 'Nobody yet', name: ' ', phone: '' },
    ],
    places: { passwords: 'Safe, 2nd floor' },
  };
  return p;
};
const document = (level: ReportLevel, p = withHelp()) => {
  const config = { ...p.config, report: { ...p.config.report, level } };
  return reportMarkdown(buildReport({ ...p, config }, { locale: 'en' }).report);
};
const ENTERED = ['Nina Muster', '+41 00 000 00 01', '0800 000 000', 'Safe, 2nd floor'];

describe('who helps', () => {
  it('stands on the emergency sheet, with room to write for the rest', () => {
    const sheet = document('emergency');
    for (const x of [...ENTERED, 'Internet provider', 'Deputy']) expect(sheet).toContain(x);
    expect(sheet).not.toContain('Nobody yet');
    const empty = document('emergency', createDefaultProject());
    for (const x of ['Responsible', 'Deputy', 'Spare disks']) expect(empty).toContain(x);
  });

  it('is in no other document', () => {
    for (const level of REPORT_LEVELS.filter((l) => l !== 'emergency'))
      for (const x of ENTERED) expect(document(level), level).not.toContain(x);
  });

  it('is kept in the project, but leaves it with no link and for nobody from outside', () => {
    const saved = parseProjectFile(serializeProject(withHelp()));
    expect(saved.ok && saved.project.config.report.help).toEqual(withHelp().config.report.help);
    const p = withHelp();
    // An open change and edits nobody has confirmed hold a design each.
    p.asRuns = structuredClone(p.config);
    p.change = { name: 'x', startedAt: '2026-12-27T00:00:00Z', before: structuredClone(p.config) } as never; // prettier-ignore
    for (const out of [
      sharedProject(p, { names: true, guests: true }),
      sharedProject(p, { names: false, guests: true }),
      withoutNotes(p),
    ])
      for (const x of ENTERED) expect(JSON.stringify(out)).not.toContain(x);
    // The project itself still has it.
    expect(p.config.report.help).toEqual(withHelp().config.report.help);
  });
});
