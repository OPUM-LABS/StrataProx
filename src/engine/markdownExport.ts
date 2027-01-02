// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { checkOf } from './designCheck.ts';
import { fileSlug } from '../lib/fileSlug.ts';
import { socketTable } from './socketTable.ts';
import { isWithoutCable } from '../model/noCable.ts';
import type { Brand } from './report/brand.ts';
import { asMarkdown } from '../lib/textBlocks.ts';
import { localDay } from '../lib/routines.ts';
import { hostName } from '../model/naming.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { billOfMaterials, lineText } from './billOfMaterials.ts';
import { APP_NAME, APP_ORG, APP_ORG_URL } from '../lib/appInfo.ts';
import { NIC_SPEED_LABEL, isHomelab } from '../model/derive.ts';
import { MESH_MODE_LABEL } from '../model/labels.ts';
import type { ProjectData, ProjectConfig } from '../model/schema.ts';
import { COLLECTOR_FILENAME } from './collectorScript.ts';
import { buildDeploymentPlan, isDone, planProgress, type PlanStep } from './deploymentPlan.ts';
import { haReadiness } from './haReadiness.ts';
import { numberOf } from './plainVlans.ts';
import { planNetwork, roleLabel, vlanLabel } from './networkGenerator.ts';
import { addressRange } from './networkRenderer.ts';
import {
  groupTitle,
  interfacesRead,
  bridgeTable,
  guestVlanRows,
  netPorts,
  trafficName,
  portGroups,
  trafficPorts,
} from './perServer.ts';
import { notesOf } from './planNotes.ts';
import { openItemText, openItems } from './openItems.ts';
import { qdeviceGuide } from './qdeviceGuide.ts';
import { type Finding } from './rulesEngine.ts';
import { confirmedFacts } from './summaryFacts.ts';
import { checkCommand } from './verifyServers.ts';

/** What a finding is about, as a nested list. */
const itemLines = ({ items }: Finding) =>
  items
    .map(
      ({ name, guest, note }) =>
        `\n  - ${name}${guest === undefined ? '' : ` (${guest})`}${note ? `: ${note}` : ''}`,
    )
    .join('');

/**
 * Markdown export of the deployment plan (PLAN.md v1.5 item 5), in the order of the plan:
 * overview, prepare, per server, cluster & storage, verify, with each step's commands and
 * files and the scripts. Pure: the same project, date and language always give the same
 * document, so it can be diffed and kept in Git.
 */

export type ExportProject = Pick<
  ProjectData,
  'config' | 'riskAcceptances' | 'checklistState' | 'servers'
> & {
  /** The customer the scripts are called after (lib/paperCustomer.ts). */
  whose?: string;
  /** What an open change wants; only put in by `documentProject`. */
  target?: ProjectConfig;
} & Partial<
    Pick<
      ProjectData,
      | 'guests'
      | 'moves'
      | 'testResults'
      | 'history'
      | 'taskLog'
      | 'backupServer'
      | 'restoreTests'
      | 'deployed'
      | 'services'
      | 'approval'
      | 'change'
      | 'handover'
      | 'recordSigned'
      | 'routinesDone'
      | 'ready'
      | 'updateRound'
      | 'nicRound'
      | 'leftRound'
    >
  >;

export interface MarkdownOptions {
  /** Whose documents it belongs to (report/brand.ts). */
  brand?: Brand | null;
  now?: Date;
  /** Include files and scripts (long for big clusters). Default true. */
  includeFiles?: boolean;
  locale?: Locale;
}

/** Escape characters that would break a Markdown table cell. */
const cell = (s: string | number) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');

function table(head: readonly string[], rows: (string | number)[][]): string {
  return [
    `| ${head.map(cell).join(' | ')} |`,
    `| ${head.map(() => '---').join(' | ')} |`,
    ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`),
  ].join('\n');
}

/** Fenced code block that survives backticks inside the code. */
export function code(text: string, lang = ''): string {
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  const fence = '`'.repeat(longest + 1);
  return `${fence}${lang}\n${text.replace(/\n$/, '')}\n${fence}`;
}

export const langOf = (file: string) =>
  file.endsWith('.sh') ? 'sh' : file.endsWith('.toml') ? 'toml' : '';

/** Steps with their ticks, commands and files. */
export function stepLines(
  list: readonly PlanStep[],
  ticks: Record<string, boolean>,
  locale: Locale,
  files = true,
): string[] {
  const M = MESSAGES[locale];
  const t = M.engine.markdown;
  const v = M.output.view;
  if (list.length === 0) return [v.nothingToDo, ''];
  return list.flatMap((s, i) => {
    const tick = isDone(ticks, s.key) ? 'x' : ' ';
    const [first = '', ...rest] = asMarkdown(s.detail);
    const extra: string[] = [];
    if (s.note) extra.push(s.note);
    if (s.commands) extra.push(code(s.commands, s.listing ? 'text' : 'sh'));
    if (s.erase) extra.push(`**${v.erase.title}** ${v.erase.text}`, code(s.erase, 'sh'));
    if (files)
      for (const f of s.files) extra.push(`\`${f.name}\``, code(f.code, langOf(f.download)));
    else if (s.files.length) extra.push(t.files(s.files.map((f) => `\`${f.name}\``).join(', ')));
    if (s.embed === 'network-matrix') extra.push(t.seeNetwork);
    if (s.embed === 'qdevice-guide') extra.push(t.seeGuide);
    return [
      `- [${tick}] **${i + 1}. ${s.title}**${s.every ? ` _(${v.every[s.every]})_` : ''}${s.kind === 'hand' ? '' : ` ${t.kind[s.kind]}`} — ${first}`,
      ...rest.flatMap((e) => ['', e.replace(/^/gm, '  ')]),
      ...extra.flatMap((e) => ['', e.replace(/^/gm, '  ')]),
      '',
    ];
  });
}

export function exportMarkdown(project: ExportProject, options: MarkdownOptions = {}): string {
  const { config, checklistState, servers } = project;
  const locale = options.locale ?? 'en';
  const now = options.now ?? new Date();
  const files = options.includeFiles ?? true;
  const M = MESSAGES[locale];
  const t = M.engine.markdown;
  const v = M.output.view;
  const plan = planNetwork(config, undefined, locale);
  const d = plan.derived;
  const evaluation = checkOf(project, locale);
  const ha = haReadiness(config, d, evaluation, locale);
  const dp = buildDeploymentPlan(config, plan, locale, servers, false, project.whose);
  const progress = planProgress(dp, checklistState);
  const isCluster = dp.nodes.length > 1;
  const out: string[] = [];
  const h = (level: number, text: string) => out.push(`${'#'.repeat(level)} ${text}`, '');
  const p = (...lines: string[]) => out.push(...lines, '');

  const steps = (list: PlanStep[]) => out.push(...stepLines(list, checklistState, locale, files));

  // ---------------------------------------------------------------- title
  h(1, config.meta.name);
  if (project.whose) p(MESSAGES[locale].engine.script.forWhom(project.whose));
  p(t.generated(config.meta.pveVersion, APP_NAME, localDay(now)));
  p(t.status(evaluation.score, ha.label, ha.detail, progress.done, progress.total));
  if (!files) p(`> ${t.filesLeftOut}`);
  // Whoever gets only the files has not seen the page: they must say it themselves.
  const unfinished = config.meta.running
    ? []
    : openItems(config, evaluation.findings, Object.keys(servers).length);
  if (unfinished.length > 0 && progress.done === 0)
    p(
      `> **${v.unfinished.title(unfinished.length)}.** ${v.unfinished.text}`,
      '>',
      ...unfinished.map((i) => `> - ${M.common.steps[i.step].title}: ${openItemText(i, M).title}`),
    );

  // ---------------------------------------------------------------- overview
  h(2, `1. ${v.stages.overview.title}`);
  h(3, t.summary);
  for (const g of confirmedFacts(config, plan, locale)) {
    h(4, g.title);
    p(table(['', ''], g.facts));
  }

  const bt = M.engine.bom;
  h(3, bt.title);
  p(bt.intro);
  p(
    table(
      [bt.colCount, bt.colItem, bt.colReason],
      billOfMaterials(config, plan, locale).map((l) => [
        `${l.count}×`,
        lineText(l),
        l.there && !config.meta.running ? bt.isThere(l.reason) : l.reason,
      ]),
    ),
  );

  const open = evaluation.findings.filter((f) => f.status === 'open');
  const accepted = evaluation.findings.filter((f) => f.status === 'accepted');
  h(3, t.review);
  p(
    t.reviewCounts(
      evaluation.passed.length,
      evaluation.passed.length + evaluation.findings.length,
      evaluation.counts.critical,
      evaluation.counts.warning,
      evaluation.counts.info,
      accepted.length,
    ),
  );
  if (isHomelab(config)) p(t.homelab);
  for (const [sev, title] of [
    ['critical', t.critical],
    ['warning', t.warnings],
    ['info', t.recommendations],
  ] as const) {
    const list = open.filter((f) => f.severity === sev);
    if (!list.length) continue;
    h(4, title);
    p(
      ...list.map(
        (f) =>
          `- **${f.title}** — ${f.detail}${f.docs ? ` ([${t.docs}](${f.docs}))` : ''}${itemLines(f)}`,
      ),
    );
  }
  if (evaluation.unknown.length) {
    h(4, t.unknown);
    p(...evaluation.unknown.map((u) => `- ${u.title}`));
  }
  if (accepted.length) {
    h(4, t.acceptedRisks);
    p(`> ${t.acceptedNote}`);
    p(
      ...accepted.map(
        (f) =>
          `- **${f.title}** (${M.common.labels.severity[f.severity]}) — ${f.detail}${itemLines(f)}\n  - ${t.reason}: _${f.acceptance?.reason ?? ''}_\n  - ${t.acceptedAt}: ${f.acceptance?.acceptedAt ?? ''}${f.acceptance?.by ? `\n  - ${M.health.review.by(f.acceptance.by)}` : ''}${f.acceptance?.review ? `\n  - ${M.health.review.on(f.acceptance.review)}` : ''}`,
      ),
    );
  }

  h(3, t.network);
  h(4, t.traffic);
  const real = interfacesRead(config, plan, servers);
  p(
    table(
      t.trafficHead,
      trafficPorts(config, plan, locale, t.meshCarrier)
        .map(({ a, iface, carrier }) => [
          trafficName(config, a, locale),
          real.has(a.role)
            ? `\`${real.get(a.role)!}\``
            : iface === a.iface
              ? `\`${iface}\``
              : iface,
          carrier,
          vlanLabel(a, t.untagged, numberOf(config, a)),
          a.subnet || '—',
          a.hostAddressed
            ? `${addressRange(config, plan, a.role)}${a.sharesAddressWith ? ` (${t.shares(roleLabel(a.sharesAddressWith, locale))})` : ''}`
            : '—',
          a.mtu,
        ])
        .concat(
          guestVlanRows(config, plan, locale).map((v) => [v.name, `\`${v.iface}\``, v.carrier, `${v.vlan}`, v.subnet, '—', 1500]), // prettier-ignore
          netPorts(config, plan, locale).map((n) => [
            n.name,
            `\`${n.iface}\``,
            n.carrier,
            `${n.vlan}`,
            n.subnet,
            n.addresses,
            n.mtu,
          ]),
        ),
    ),
  );
  const bridges = bridgeTable(config, plan, locale);
  if (bridges.length > 0) {
    h(4, t.bridges);
    p(table(t.bridgesHead, bridges.map((b) => [`\`${b.name}\``, b.port, b.vlans, b.note]))); // prettier-ignore
  }
  for (const g of portGroups(config, plan, true)) {
    h(4, groupTitle(t.ports, g));
    p(
      table(
        t.portsHead,
        g.plan.nics.map((nic) => {
          const link = g.plan.links.find((l) => l.members.some((m) => m.name === nic.name));
          const inMesh = g.plan.mesh?.ports.includes(nic.name);
          return [
            `\`${nic.name}\``,
            M.common.num(NIC_SPEED_LABEL[nic.speed]),
            [
              inMesh
                ? 'mesh'
                : link?.kind === 'bond'
                  ? `${link.name} (${link.bondMode})`
                  : (link?.bridge ?? '—'),
              link?.to && `→ ${M.engine.router.box.router}`,
              isWithoutCable(config, g.node, nic.ref) && M.engine.switchFaces.noCable,
            ]
              .filter(Boolean)
              .join(', '),
            inMesh ? g.plan.mesh!.mtu : (link?.mtu ?? 1500),
          ];
        }),
      ),
    );
  }
  const sockets = socketTable(config, plan, locale);
  if (sockets.length > 0) {
    h(4, t.sockets);
    p(table(t.socketsHead, sockets));
  }
  if (plan.mesh) {
    h(4, t.mesh(MESH_MODE_LABEL[plan.mesh.mode]));
    p(
      table(
        t.meshHead,
        plan.mesh.cabling.map((c, i) => [
          i + 1,
          `${hostName(config, c.a.node)}:${c.a.port}`,
          `${hostName(config, c.b.node)}:${c.b.port}`,
        ]),
      ),
    );
  }
  const notes = notesOf(config, plan, locale);
  if (notes.length) {
    h(4, t.notes);
    p(...notes.map((n) => `- ${n}`));
  }

  const guide = qdeviceGuide(config, plan, locale);
  // Of one that would only be better the design check speaks; a guide would look like a step.
  if (d.hasQDevice || guide.applicability === 'required') {
    h(3, t.qdevice);
    p(`> ${guide.verdict}`);
    guide.sections.forEach((s, i) => {
      h(4, `${i + 1}. ${s.title}`);
      if (s.paragraphs.length) p(...s.paragraphs.flatMap((x) => [x, '']).slice(0, -1));
      if (s.bullets) p(...s.bullets.map((b) => `- ${b}`));
      if (s.warning) p(`> ⚠ ${s.warning}`);
      for (const c of s.commands ?? []) p(t.onHost(c.on), code(c.code, 'sh'));
    });
  }

  if (dp.alreadyDone.length) {
    h(3, t.alreadyDone);
    const reasons = [...new Set(dp.alreadyDone.map((x) => x.reason))];
    p(
      ...reasons.map(
        (r) =>
          `- ${v.alreadyDone[r]([...new Set(dp.alreadyDone.filter((x) => x.reason === r).flatMap((x) => x.hosts))].join(', '))}`,
      ),
    );
  }

  // ---------------------------------------------------------------- prepare
  h(2, `2. ${v.stages.prepare.title}`);
  p(`_${v.stages.prepare.intro}_`);
  steps(dp.prepare);

  // ---------------------------------------------------------------- per server
  h(2, `3. ${v.stages.node.title}`);
  p(`_${v.stages.node.intro}_`);
  dp.nodes.forEach((n, i) => {
    h(3, n.fqdn);
    const script = dp.scripts[i];
    if (script) {
      p(t.setupScript(script.filename));
      if (files) p(code(script.code, 'sh'));
    }
    steps(dp.perNode[i] ?? []);
  });

  // ---------------------------------------------------------------- cluster
  const clusterStage = isCluster
    ? v.stages.cluster
    : { title: v.standaloneTitle, intro: v.standaloneIntro };
  h(2, `4. ${clusterStage.title}`);
  p(`_${clusterStage.intro}_`);
  if (dp.pbsScript) {
    p(t.pbsScript(dp.pbsScript.filename));
    if (files) p(code(dp.pbsScript.code, 'sh'));
  }
  p(t.clusterScript(dp.clusterScript.filename, dp.nodes[0]!.hostname));
  if (files) p(code(dp.clusterScript.code, 'sh'));
  steps(dp.cluster);

  // ---------------------------------------------------------------- verify
  h(2, `5. ${v.stages.verify.title}`);
  p(`_${v.stages.verify.intro}_`);
  h(3, t.check);
  p(t.checkIntro, code(checkCommand(config, plan, COLLECTOR_FILENAME), 'sh'));
  steps(dp.verify);

  // ---------------------------------------------------------------- operate
  h(2, `6. ${v.stages.operate.title}`);
  p(`_${v.stages.operate.intro}_`);
  steps(dp.operate.filter((s) => s.every || !s.own));

  // ---------------------------------------------------------------- footer
  const f = M.app.footer;
  const credit = options.brand && !options.brand.credit ? [] : [`${M.engine.report.createdWith(APP_NAME)} [${APP_ORG}](${APP_ORG_URL})`, '']; // prettier-ignore
  p('---', '', ...credit, `_${f.disclaimer}_`);

  return (
    out
      .join('\n')
      .replace(/[ \t]+$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trimEnd() + '\n'
  );
}

export function markdownFileName(name: string): string {
  return `${fileSlug(name)}.md`;
}

export { fileSlug };
