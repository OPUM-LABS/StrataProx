// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { paperName } from '../../lib/paperCustomer.ts';
import { useLocale, setLocale, useT, MESSAGES, type Messages } from '../../i18n/index.ts';
import { downloadText } from '../../lib/download.ts';
import { hasService } from '../../lib/service.ts';
import { signOut } from '../../store/signOut.ts';
import { setExpert, useExpert } from '../../lib/expert.ts';
import { openPage } from '../../lib/hashNav.ts';
import { useTheme } from '../../lib/theme.ts';
import { projectFileName, serializeProject } from '../../model/projectFile.ts';
import { showActivity } from '../../store/activity.ts';
import { customerLabel } from '../../lib/rightsText.ts';
import { mayCopy, useAccess } from '../../store/access.ts';
import { projectLibrary, useLibraryIndex, type LibraryResult } from '../../store/projectLibrary.ts';
import { pickProjectData, projectStore, useProject } from '../../store/projectStore.ts';
import { openReadWindow } from '../../store/readWindow.ts';
import { useGuestActions } from '../guests/useGuestActions.ts';
import { resetOpenProject } from '../projects/resetProject.ts';
import { useInto } from '../service/useInto.ts';
import type { SearchAction } from './SearchDialog.tsx';

const exportProject = () => {
  const state = projectStore.getState();
  downloadText(
    projectFileName(paperName(state.config.meta.name)),
    serializeProject(pickProjectData(state)),
    'application/json',
  );
};

/** What the search can do at once; what it can open is in engine/search.ts. */
export function useSearchActions({
  onCreate,
  onLibraryResult,
  onOpenSamples,
  onImport,
  onShowProject,
}: {
  onCreate: () => void;
  onLibraryResult: (result: LibraryResult) => void;
  onOpenSamples: () => void;
  onImport: () => void;
  /** To the page of the open project that fits how far it is. */
  onShowProject: () => void;
}): SearchAction[] {
  const { projects, activeId } = useLibraryIndex();
  const access = useAccess();
  const t = useT();
  const locale = useLocale();
  const [theme, toggleTheme] = useTheme();
  const expert = useExpert();
  const { create } = useGuestActions();
  const into = useInto();
  const name = useProject((s) => s.config.meta.name);
  const action = (
    id: string,
    title: (m: Messages) => string,
    words: string,
    run: () => void,
  ): SearchAction => ({
    ...{ id, title: title(t), run },
    words: `${title(MESSAGES[locale === 'de' ? 'en' : 'de'])} ${words}`,
  });
  return [
    action(
      'create-vm',
      (m) => m.guests.list.createVm,
      'new guest vm virtual machine add create plan neu neue vm anlegen erstellen',
      () => create('linux'),
    ),
    action(
      'create-container',
      (m) => m.guests.list.createContainer,
      'new guest lxc add create neu anlegen erstellen',
      () => create('container'),
    ),
    action(
      'read',
      (m) => m.service.reads.title,
      'read again now refresh collect collector scan erneut neu einlesen sammeln aktualisieren',
      () => (hasService ? showActivity(true) : openReadWindow(into)),
    ),
    ...(hasService
      ? [
          action(
            'activity',
            (m) => m.service.activity.title,
            'running downloads progress background jobs notifications läuft fortschritt hintergrund benachrichtigungen',
            () => showActivity(true),
          ),
        ]
      : []),
    // Whoever looks for a customer or a project means that one, not something in the open one.
    ...access.customers
      .filter((c) => c.name)
      .map((c) =>
        action(
          `customer-${c.id}`,
          (m) => m.projects.openCustomer(c.name),
          `${c.number ?? ''} customer kunde`,
          () => openPage({ view: 'customers', customer: c.id }),
        ),
      ),
    // The open one too: nobody has to know which one that is.
    ...projects.map((p) => {
      const c = access.customers.find((x) => x.id === access.projects[p.id]?.customer);
      return action(
        `project-${p.id}`,
        (m) => m.projects.openNamed(p.name),
        [c ? customerLabel(c, t) : '', access.projects[p.id]?.number ?? ''].join(' '),
        () => {
          if (p.id !== activeId) onLibraryResult(projectLibrary().switchTo(p.id));
          onShowProject();
        },
      );
    }),
    action('new', (m) => m.projects.create, 'project start', onCreate),
    ...(!hasService || mayCopy(activeId, access)
      ? [
          action(
            'duplicate',
            (m) => m.projects.duplicate,
            'copy variant kopie',
            () => onLibraryResult(projectLibrary().duplicate(t.projects.duplicateName(name))),
          ),
        ]
      : []),
    action('samples', (m) => m.app.topBar.samplesTitle, 'example template vorlage', onOpenSamples),
    action(
      'import',
      (m) => m.app.topBar.importTitle,
      'open load file öffnen laden project projekt cluster collector read lesen',
      onImport,
    ),
    action(
      'export',
      (m) => m.app.topBar.exportTitle,
      'save download file speichern',
      exportProject,
    ),
    action(
      'theme',
      (m) => (theme === 'dark' ? m.app.topBar.lightTheme : m.app.topBar.darkTheme),
      'dark light mode colour appearance farbe dunkel hell darstellung aussehen',
      toggleTheme,
    ),
    action(
      'expert',
      (m) => (expert ? m.app.topBar.expertOff : m.app.topBar.expertOn),
      'expert view i know proxmox hide score explanations hints commands compact expertenansicht experte erklärungen hinweise ausblenden punkte befehle kompakt',
      () => void setExpert(!expert),
    ),
    action(
      'language',
      (m) => (locale === 'de' ? m.common.search.inEnglish : m.common.search.inGerman),
      'language sprache english deutsch',
      () => setLocale(locale === 'de' ? 'en' : 'de'),
    ),
    action(
      'reset',
      (m) => m.app.topBar.reset,
      'delete empty leeren',
      () => void resetOpenProject(),
    ),
    ...(hasService
      ? [action('sign-out', (m) => m.service.signOut, 'log out logout leave abmelden', () => void signOut())] // prettier-ignore
      : []),
  ];
}
