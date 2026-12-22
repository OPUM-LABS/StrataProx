import { ExternalLink } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  BIND_DOC,
  decideGuest,
  DEFAULT_FOLDER,
  DEVICE_DOCS,
  folderCommands,
  VIRTIOFS_DOC,
  deviceCommands,
  GUEST_NEEDS,
  guestGuide,
  guideApplies,
  MAPPING_DOC,
  type GuestNeed,
  type GuideSection,
} from '../../engine/guestGuide.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { useRoute } from '../../lib/hashNav.ts';
import { keepEditsOf } from '../../store/guestEdits.ts';
import { useProject } from '../../store/projectStore.ts';
import { Commands } from '../ui/Commands.tsx';
import { FoldAll } from '../ui/FoldAll.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { GuestEditor } from './GuestEditor.tsx';
import { GuestList } from './GuestList.tsx';
import { GuestUsage } from './GuestUsage.tsx';
import { GuestServerCheck } from './GuestServerCheck.tsx';

/**
 * “VMs & containers” (PLAN.md v1.28): the guest chosen in the list on the left, or all of
 * them; below, the guide, with the parts open that matter for this guest.
 */
export function GuestsView() {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const guests = useProject((s) => s.guests);
  const [route] = useRoute();
  const locale = useLocale();
  const t = useT().guests;
  const guide = useMemo(() => guestGuide(config, servers, locale), [config, servers, locale]);
  const guest = route.view === 'guests' ? guests.find((g) => g.id === route.guest) : undefined;
  const openId = route.view === 'guests' ? route.guest : undefined;
  useEffect(() => keepEditsOf(openId), [openId]);
  useEffect(() => () => keepEditsOf(undefined), []);
  const part = (id: GuideSection['id']) => (
    <Guide
      section={guide.find((s) => s.id === id)!}
      startsFolded={!guest || !guideApplies(id, guest.kind)}
    />
  );
  return (
    <div className="flex flex-col gap-5">
      {guest ? (
        <GuestEditor key={guest.id} guest={guest} />
      ) : (
        <>
          <header>
            <p className="font-mono text-xs text-accent-700 dark:text-accent-400">
              {config.meta.name}
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">{t.title}</h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t.intro}</p>
          </header>
          {guests.length > 0 && <GuestUsage />}
          <GuestList />
          <GuestServerCheck />
        </>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{t.rail.guide}</h2>
        <FoldAll />
      </div>
      <Decide startsFolded={guests.length > 0} />
      {part('vm')}
      {part('windows')}
      {part('container')}
      <Devices
        nodes={allNodes(config).map((n) => n.hostname)}
        startsFolded={!guest || (guest.device === 'none' && guest.folders.length === 0)}
      />
      {part('mistakes')}
    </div>
  );
}

function Decide({ startsFolded }: { startsFolded: boolean }) {
  const t = useT().guests.decide;
  const [needs, setNeeds] = useState<GuestNeed[]>([]);
  const { choice, because, against } = decideGuest(needs);
  return (
    <FormSection
      id="guests-decide"
      title={t.title}
      question={t.question}
      startsFolded={startsFolded}
    >
      <div className="@container">
        <ul className="grid grid-cols-1 gap-x-6 gap-y-2.5 @lg:grid-cols-2">
          {GUEST_NEEDS.map((n) => (
            <li key={n}>
              <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={needs.includes(n)}
                  onChange={(e) =>
                    setNeeds(e.target.checked ? [...needs, n] : needs.filter((x) => x !== n))
                  }
                  className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-accent-500"
                />
                {t.needs[n].label}
              </label>
            </li>
          ))}
        </ul>
      </div>
      <div
        aria-live="polite"
        className="rounded-sm border-l-2 border-accent-500 bg-accent-500/10 px-4 py-3 text-sm"
      >
        <p className="font-semibold">{t[choice]}</p>
        {because.length === 0 ? (
          <p className="mt-1">{t.noNeed}</p>
        ) : (
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {because.map((n) => (
              <li key={n}>{t.needs[n].why}</li>
            ))}
          </ul>
        )}
        {against.length > 0 && <p className="mt-2 font-medium">{t.against}</p>}
      </div>
    </FormSection>
  );
}

function Guide({ section, startsFolded }: { section: GuideSection; startsFolded: boolean }) {
  return (
    <FormSection
      id={`guests-${section.id}`}
      title={section.title}
      description={section.intro}
      startsFolded={startsFolded}
    >
      <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
        {section.items.map((i) => (
          <li key={i.id} className="py-3 first:pt-0 last:pb-0">
            <h3 className="text-sm font-semibold">{i.title}</h3>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              <InlineCode text={i.text} /> {i.doc && <DocLink href={i.doc} about={i.title} />}
            </p>
          </li>
        ))}
      </ul>
    </FormSection>
  );
}

const DEVICES = ['igpu', 'nvidia', 'pci', 'usb'] as const;

function Devices({ nodes, startsFolded }: { nodes: string[]; startsFolded: boolean }) {
  const locale = useLocale();
  const t = useT().guests.devices;
  return (
    <FormSection
      id="guests-devices"
      title={t.title}
      question={t.question}
      description={`${t.intro} ${t.examples}`}
      startsFolded={startsFolded}
    >
      {nodes.length > 1 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">{t.mapping.title}</h3>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {t.mapping.text} <DocLink href={MAPPING_DOC} about={t.mapping.title} />
          </p>
          <p className="text-sm text-slate-600 dark:text-slate-400">{t.mapping.live}</p>
        </section>
      )}
      {DEVICES.map((d) => {
        const container = d === 'igpu' || d === 'nvidia';
        return (
          <section key={d} className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">{t.kinds[d].title}</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              <InlineCode text={t.kinds[d].text} />{' '}
              <DocLink href={DEVICE_DOCS[d]} about={t.kinds[d].title} />
            </p>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              <strong className="font-medium text-slate-900 dark:text-slate-100">
                {t.effect}:
              </strong>{' '}
              <InlineCode text={t.kinds[d].effect} />
            </p>
            <Commands
              text={deviceCommands(d, container ? 200 : 100, { container, nodes }, locale).join(
                '\n',
              )}
            />
            {d === 'usb' && (
              <Commands
                text={deviceCommands(d, 200, { container: true, nodes }, locale).join('\n')}
              />
            )}
          </section>
        );
      })}
      <FolderKind
        texts={t.vmFolder}
        doc={VIRTIOFS_DOC}
        commands={folderCommands([DEFAULT_FOLDER], 100, { container: false, nodes }, locale)}
      />
      <FolderKind
        texts={t.containerFolder}
        doc={BIND_DOC}
        commands={folderCommands([DEFAULT_FOLDER], 200, { container: true, nodes }, locale)}
      >
        <p className="text-sm text-slate-600 dark:text-slate-400">{t.containerFolder.nested}</p>
        <Commands
          text={folderCommands(
            [{ ...DEFAULT_FOLDER, nested: true }],
            200,
            { container: true, nodes },
            locale,
          ).join('\n')}
        />
      </FolderKind>
    </FormSection>
  );
}

function FolderKind({
  texts,
  doc,
  commands,
  children,
}: {
  texts: { title: string; text: string; effect: string };
  doc: string;
  commands: string[];
  children?: ReactNode;
}) {
  const t = useT().guests.devices;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{texts.title}</h3>
      <p className="text-sm text-slate-600 dark:text-slate-400">
        <InlineCode text={texts.text} /> <DocLink href={doc} about={texts.title} />
      </p>
      <p className="text-sm text-slate-600 dark:text-slate-400">
        <strong className="font-medium text-slate-900 dark:text-slate-100">{t.effect}:</strong>{' '}
        <InlineCode text={texts.effect} />
      </p>
      <Commands text={commands.join('\n')} />
      {children}
    </section>
  );
}

function DocLink({ href, about }: { href: string; about: string }) {
  const t = useT().guests;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 font-medium whitespace-nowrap text-accent-700 underline underline-offset-2 dark:text-accent-400"
    >
      {t.docs}
      <span className="sr-only">: {about}</span>
      <ExternalLink className="h-3 w-3" aria-hidden />
    </a>
  );
}
