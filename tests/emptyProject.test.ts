// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { expect, it } from 'vitest';
import { isEmptyProject } from '../src/lib/emptyProject.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';

it('knows an empty project also after it was saved and read again', () => {
  const again = (change: (p: ReturnType<typeof createDefaultProject>) => void = () => {}) => {
    const p = createDefaultProject();
    change(p);
    const r = parseProjectFile(serializeProject(p));
    if (!r.ok) throw new Error('unreadable');
    return r.project;
  };
  expect(isEmptyProject(createDefaultProject())).toBe(true);
  expect(isEmptyProject(again())).toBe(true);
  expect(isEmptyProject(again((p) => (p.config.cluster.nodeCount += 1)))).toBe(false);
});
