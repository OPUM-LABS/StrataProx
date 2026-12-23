/// <reference types="node" />
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkDataFormat, DATA_FORMAT } from '../service/dataFormat.ts';
import { DOCKER_GUIDE } from '../src/lib/appInfo.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { SCHEMA_VERSION } from '../src/model/schema.ts';

const text = (path: string) => readFileSync(path, 'utf8');

describe('the format of the data folder', () => {
  let dir = '';
  const lines: string[] = [];
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'strataprox-format-'));
    lines.length = 0;
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const check = () => checkDataFormat(dir, (l) => lines.push(l));

  it('is written once, also into a folder from before there was one', () => {
    writeFileSync(join(dir, 'login.json'), '{}');
    check();
    check();
    expect(text(join(dir, 'format'))).toBe(`${DATA_FORMAT}\n`);
    expect(readdirSync(dir).sort()).toEqual(['format', 'login.json']);
  });

  it('keeps an older version from starting on newer data, and changes nothing', () => {
    writeFileSync(join(dir, 'format'), `${DATA_FORMAT + 1}\n`);
    expect(check).toThrow(/newer StrataProx/);
    expect(text(join(dir, 'format'))).toBe(`${DATA_FORMAT + 1}\n`);
  });

  it('does not stop StrataProx when only this file is damaged', () => {
    writeFileSync(join(dir, 'format'), '\0\0');
    check();
    expect(text(join(dir, 'format'))).toBe(`${DATA_FORMAT}\n`);
    expect(lines).toHaveLength(1);
  });

  it('goes up together with the version of the project files', () => {
    // An older StrataProx cannot open newer projects, so change both, and this line.
    expect({ DATA_FORMAT, SCHEMA_VERSION }).toEqual({ DATA_FORMAT: 1, SCHEMA_VERSION: 1 });
  });
});

describe('the image', () => {
  it('has the same backup command in the app and in the guide', () => {
    const guide = text('service/DOCKER.md');
    for (const l of ['en', 'de'] as const) {
      const command = /`(docker compose exec[^`]+)`/.exec(
        MESSAGES[l].service.access.first.backup.docker,
      )?.[1];
      expect(command).toMatch(/ tar cz -C \/data \. > /);
      expect(guide).toContain(command);
    }
  });

  it('gives the container the same three rights with both compose files, and none without', () => {
    const rights = /cap_add: \[NET_BIND_SERVICE, NET_ADMIN, NET_RAW\]/;
    for (const f of ['compose.host.yaml', 'compose.macvlan.yaml']) {
      expect(text(f)).toMatch(rights);
      expect(text('service/DOCKER.md')).toContain(`COMPOSE_FILE=compose.yaml:${f}`);
      // What a file asks for stands in the example.
      for (const [, name] of text(f).matchAll(/\$\{(STRATAPROX_INSTALL_\w+):\?/g))
        expect(text('service/DOCKER.md')).toContain(`\n${name}=`);
    }
    expect(text('compose.yaml')).not.toContain('cap_add');
    expect(text('compose.yaml')).toContain('no-new-privileges:true');
  });

  it('has the chapter the page links to', () => {
    const [, anchor] = DOCKER_GUIDE.split('#');
    const chapters = [...text('service/DOCKER.md').matchAll(/^## (.+)$/gm)].map((m) =>
      m[1]!.toLowerCase().replaceAll(' ', '-'),
    );
    expect(chapters).toContain(anchor);
  });

  it('answers the health check only while the service runs', () => {
    const main = text('service/main.ts');
    const commands = [...main.matchAll(/^ {2}case '([a-z-]+)':/gm)].map((m) => m[1]);
    expect(commands).toContain('health');
    expect(text('Dockerfile')).toContain('"/opt/strataprox/strataprox.mjs", "health"');
    // Nothing answers on this port.
    const r = spawnSync(process.execPath, ['service/main.ts', 'health'], {
      env: { ...process.env, STRATAPROX_PORT: '1' },
      encoding: 'utf8',
    });
    expect(r.stderr).toContain('ECONNREFUSED');
    expect(r.status).toBe(1);
  });
});
