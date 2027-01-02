// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { leftToOrder, orderOfChange } from '../../lib/orderOfChange.ts';
import { withoutOnTheWay } from '../../lib/ordered.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useAccess } from '../../store/access.ts';
import {
  customerNameOf,
  paperName,
  customerOfProject,
  withPaperCustomer,
} from '../../lib/paperCustomer.ts';
import { ArrowRight, FileArchive, FileJson, FileType } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { billOfMaterials, toOrder } from '../../engine/billOfMaterials.ts';
import { exportFiles, isInUse, zipFileName } from '../../engine/exportBundle.ts';
import { buildReport } from '../../engine/report/build.ts';
import { builtConfig, describedProject } from '../../engine/asBuilt.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT, type Locale } from '../../i18n/index.ts';
import { downloadBytes, downloadText } from '../../lib/download.ts';
import { toHash, openPage } from '../../lib/hashNav.ts';
import { RECIPIENTS, type Recipient } from '../../lib/passOn.ts';
import { createZip } from '../../lib/zip.ts';
import { projectFileName, serializeProject } from '../../model/projectFile.ts';
import type { ProjectData, ReportLevel } from '../../model/schema.ts';
import { useBrand } from '../../store/branding.ts';
import { pickProjectData, useProject } from '../../store/projectStore.ts';
import { documentName, saveWord } from '../docs/saveWord.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { DocumentLanguage } from './DocumentLanguage.tsx';
import { OrderDownloads } from './OrderDownloads.tsx';
import { ShareLink } from './ShareLink.tsx';

const LINK = 'font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400';

/** The plan for someone else, at any time: who gets it decides what goes along. */
export function PassOnCard() {
  const state = useProject((s) => s);
  const { config, change } = state;
  const network = useNetworkPlan(false);
  const ui = useLocale();
  const locale = config.report.language ?? ui;
  const p = useT().output.export.passOn;
  const [to, setTo] = useState<Recipient | ''>('');

  // All of it: an open change, the log and the history belong to the project file in there.
  const paperFor = customerOfProject(useLibraryIndex().activeId, useAccess());
  const project = useMemo(
    () => withPaperCustomer(pickProjectData(state), paperFor),
    [state, paperFor],
  );
  const used = isInUse(project);
  /** What the sales department is to order, in their words. */
  const lines = (l: Locale) =>
    change
      ? leftToOrder(change, project, l, true)
      : withoutOnTheWay(billOfMaterials(builtConfig(config, project), network, l, { forSales: true }), project); // prettier-ignore
  const wanted = toOrder(lines(ui));
  /** Part of it is ordered: its files say so in their names, or both lists look the same. */
  const rest = change !== undefined && leftToOrder(change, project, ui).length < orderOfChange(change, project, ui).length; // prettier-ignore

  return (
    <FormSection id="plan-pass" title={p.title} description={p.text}>
      <Segmented<Recipient | ''>
        label={p.who}
        variant="cards"
        columns={3}
        value={to}
        options={RECIPIENTS.map((r) => {
          const x = p.to[r];
          const nothing = r === 'sales' && wanted.length === 0;
          return {
            value: r,
            label: used && 'inUse' in x ? x.inUse : x.label,
            description: nothing ? p.nothingToOrder : x.short,
            disabled: nothing,
          };
        })}
        onChange={setTo}
      />
      {to !== '' && (
        <div
          role="status"
          className="flex flex-col gap-4 rounded-md border-l-4 border-accent-500 bg-accent-50 dark:bg-accent-500/5 px-4 py-3"
        >
          {to === 'customer' && (
            <>
              <DocumentFor
                key={locale}
                project={project}
                level="overview"
                locale={locale}
                primary
              />
            </>
          )}
          {to === 'sales' && (
            <>
              <p className="text-sm">{p.salesText}</p>
              <OrderDownloads lines={lines} rest={rest} about={change?.name ?? ''} />
              <p className="text-sm">
                {wanted.some((l) => l.open) &&
                  `${p.salesOpen(wanted.filter((l) => l.open).length)} `}
                <a
                  className={LINK}
                  href={toHash(change ? { view: 'change' } : { view: 'output', tab: 'order' })}
                >
                  {change ? p.toChange : p.toOrder}
                </a>
              </p>
            </>
          )}
          {to === 'installer' && (
            <>
              <ZipFiles project={project} locale={locale} primary />
              <DocumentFor key={locale} project={project} level="full" locale={locale} />
            </>
          )}
          {to === 'colleague' && (
            <>
              <p className="text-sm">{p.linkText}</p>
              <ShareLink />
              <ProjectFile project={project} text={p.fileInstead} />
            </>
          )}
          {to === 'backup' && (
            <>
              <ProjectFile project={project} text={p.fileText} primary />
              <ZipFiles project={project} locale={locale} />
            </>
          )}
          {to !== 'colleague' && (
            <DocumentLanguage scripts={to === 'installer' || to === 'backup'} />
          )}
        </div>
      )}
    </FormSection>
  );
}

/** One thing to take along: what it is, and its button. */
function Part({ text, children }: { text: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2">
      <p className="text-sm">{text}</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">{children}</div>
    </div>
  );
}

function DocumentFor({
  project,
  level,
  locale,
  primary = false,
}: {
  project: ProjectData;
  level: ReportLevel;
  locale: Locale;
  primary?: boolean;
}) {
  const t = useT();
  const p = t.output.export.passOn;
  const update = useProject((s) => s.updateReport);
  const [failed, setFailed] = useState(false);
  const brand = useBrand();
  const report = useMemo(() => {
    const d = describedProject(project);
    const config = { ...d.config, report: { ...d.config.report, level } };
    return buildReport({ ...d, config }, { locale, brand }).report;
  }, [project, level, locale, brand]);
  return (
    <>
      <Part
        text={
          level === 'overview'
            ? p.customerText(report.chapters.map((c) => c.title).join(', '))
            : isInUse(project)
              ? p.documentInUse
              : p.documentText
        }
      >
        <Button
          variant={primary ? 'primary' : 'secondary'}
          icon={<FileType className="h-4 w-4" aria-hidden />}
          onClick={() =>
            void saveWord(documentName(project.config.meta.name, report, 'docx'), report).then(
              () => setFailed(false),
              () => setFailed(true),
            )
          }
        >
          {p.word}
        </Button>
        <Button
          variant="ghost"
          icon={<ArrowRight className="h-4 w-4" aria-hidden />}
          onClick={() => {
            update({ level });
            openPage({ view: 'docs' });
          }}
        >
          {p.look}
        </Button>
      </Part>
      {failed && <p className="text-sm text-red-700 dark:text-red-400">{t.output.docs.failed}</p>}
    </>
  );
}

function ZipFiles({
  project,
  locale,
  primary = false,
}: {
  project: ProjectData;
  locale: Locale;
  primary?: boolean;
}) {
  const p = useT().output.export.passOn;
  const brand = useBrand();
  const { activeId } = useLibraryIndex();
  const files = useMemo(
    () =>
      exportFiles(project, {
        locale,
        brand,
        name: paperName(project.config.meta.name),
        whose: customerNameOf(activeId),
      }),
    [project, locale, brand, activeId],
  );
  return (
    <Part
      text={
        project.change
          ? p.zipChange(project.change.name)
          : isInUse(project)
            ? p.zipInUse
            : p.zipText
      }
    >
      <Button
        variant={primary ? 'primary' : 'secondary'}
        icon={<FileArchive className="h-4 w-4" aria-hidden />}
        onClick={() =>
          downloadBytes(
            zipFileName(paperName(project.config.meta.name)),
            createZip(files),
            'application/zip',
          )
        }
      >
        {p.zip}
      </Button>
      <span className="text-xs text-slate-600 dark:text-slate-400">{p.zipCount(files.length)}</span>
    </Part>
  );
}

function ProjectFile({
  project,
  text,
  primary = false,
}: {
  project: ProjectData;
  text: string;
  primary?: boolean;
}) {
  const p = useT().output.export.passOn;
  return (
    <Part text={text}>
      <Button
        variant={primary ? 'primary' : 'secondary'}
        icon={<FileJson className="h-4 w-4" aria-hidden />}
        onClick={() =>
          downloadText(
            projectFileName(paperName(project.config.meta.name)),
            serializeProject(project),
            'application/json',
          )
        }
      >
        {p.file}
      </Button>
    </Part>
  );
}
