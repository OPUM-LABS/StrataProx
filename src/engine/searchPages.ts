import type { Messages } from '../i18n/messages.ts';
import type { Route } from '../lib/routes.ts';

/**
 * The pages of the app outside of the design, and the parts of them somebody looks for by name:
 * the nightly email, the history, the certificate. tests/search.test.ts compares the parts with
 * the sections there are. The design has its fields (searchFields.ts), the plan its steps.
 */

export interface AppHas {
  /** The self-hosted StrataProx. */
  service: boolean;
  /** It may set up new servers. */
  deploy: boolean;
  /** Who looks for it looks after StrataProx itself. */
  admin: boolean;
  /** There is a cluster; before, the pages about it have nothing to show. */
  built: boolean;
}

export interface SearchPage {
  id: string;
  title: (t: Messages) => string;
  /** The page it is on, or the part of the app; '' = it stands for itself. */
  place?: (t: Messages) => string;
  route: Route;
  /** Its sections, the first there is. */
  at?: string[];
  /** More words, in both languages. */
  words?: string;
  needs?: 'service' | 'deploy' | 'admin';
  /** Is about a cluster that is there. */
  cluster?: true;
}

const operation = (t: Messages) => t.output.operation.title;
const settings = (t: Messages) => t.service.access.title;

export const SEARCH_PAGES: readonly SearchPage[] = [
  // Operation
  {
    ...{ id: 'today', title: (t) => t.output.operation.today, place: operation, cluster: true },
    route: { view: 'operation' },
    words: 'operation betrieb problems wrong due probleme fällig dashboard übersicht',
  },
  {
    ...{ id: 'tasks', title: (t) => t.output.view.routines.title, place: operation, cluster: true },
    route: { view: 'tasks' },
    words: 'routines due calendar reminder fällig kalender aufgaben erinnerung wartung maintenance',
  },
  {
    ...{ id: 'op-log', title: (t) => t.output.operation.log.title, place: (t) => t.output.view.routines.title }, // prettier-ignore
    ...{ route: { view: 'tasks' }, at: ['op-log'], cluster: true },
    words: 'who did what when wer wann protokoll logbuch',
  },
  {
    ...{ id: 'op-mail', title: (t) => t.service.mail.title, place: (t) => t.output.view.routines.title }, // prettier-ignore
    ...{ route: { view: 'tasks' }, at: ['op-mail'], needs: 'service', cluster: true },
    words: 'nightly email mail e-mail night report notification smtp notify nächtlich nacht bericht benachrichtigung', // prettier-ignore
  },
  {
    ...{ id: 'updates', title: (t) => t.guided.updates.section, place: operation, cluster: true },
    route: { view: 'updates' },
    words: 'install proxmox updates upgrade patch apt kernel reboot maintenance aktualisieren aktualisierung neustart wartung', // prettier-ignore
  },
  {
    ...{ id: 'security', title: (t) => t.security.title, place: operation, cluster: true },
    route: { view: 'security' },
    words: 'cve cves vulnerability vulnerabilities holes scanner exploit kev patch updates lücken schwachstellen sicherheitslücken', // prettier-ignore
  },
  {
    ...{ id: 'loss', title: (t) => t.output.operation.loss, place: operation, cluster: true },
    route: { view: 'loss' },
    words: 'disaster recovery katastrophe ausfall notfall emergency',
  },
  {
    ...{ id: 'op-ready', title: (t) => t.projects.ready.title, place: (t) => t.output.operation.loss }, // prettier-ignore
    ...{ route: { view: 'loss' }, at: ['op-ready'], cluster: true },
    words: 'emergency prepared rescue file notfall vorbereitet rettungsdatei',
  },
  {
    ...{ id: 'restore-test', title: (t) => t.guided.restore.title, place: (t) => t.output.operation.loss }, // prettier-ignore
    ...{ route: { view: 'restore-test' }, cluster: true },
    words: 'backup recovery verify pbs sicherung wiederherstellung wiederherstellen prüfen',
  },
  {
    ...{ id: 'rebuild', title: (t) => t.projects.rebuild.title, place: (t) => t.output.operation.loss }, // prettier-ignore
    ...{ route: { view: 'rebuild' }, cluster: true },
    words: 'rebuild disaster attack ransomware fire restore recovery angriff brand katastrophe wiederherstellen neu aufbauen ausfall', // prettier-ignore
  },
  {
    ...{ id: 'status', title: (t) => t.output.operation.health, place: operation, cluster: true },
    route: { view: 'status' },
    words: 'health status ceph quorum swap ram memory gesundheit zustand',
  },
  {
    ...{ id: 'history', title: (t) => t.service.history.title, place: (t) => t.output.operation.health }, // prettier-ignore
    ...{ route: { view: 'status' }, at: ['history'], needs: 'service', cluster: true },
    words: 'nightly read schedule time zone night trend wear what changed days verlauf zeitplan uhrzeit nacht nächtlich auslesen entwicklung', // prettier-ignore
  },
  {
    ...{ id: 'op-access', title: (t) => t.guided.access.title, place: (t) => t.output.operation.health }, // prettier-ignore
    ...{ route: { view: 'status' }, at: ['op-access'], cluster: true },
    words: 'permission users groups roles tokens accounts who may berechtigung berechtigungen rechte benutzer gruppen rollen konten', // prettier-ignore
  },
  {
    ...{ id: 'check', title: (t) => t.output.operation.against, place: operation, cluster: true },
    route: { view: 'check' },
    words: 'compare differences drift check against vergleichen unterschiede abweichung',
  },
  {
    ...{ id: 'connections', title: (t) => t.service.reads.connections, route: { view: 'connections' } }, // prettier-ignore
    needs: 'service',
    words: 'connect connection connected ssh verbinden verbindung verbunden',
  },
  {
    ...{ id: 'connected-servers', title: (t) => t.service.reads.serversTitle, place: (t) => t.service.reads.connections }, // prettier-ignore
    ...{ route: { view: 'connections' }, at: ['connected-servers'], needs: 'service' },
    words: 'connect a server ssh key read pbs verbinden schlüssel auslesen',
  },
  {
    ...{ id: 'connected-devices', title: (t) => t.security.devices.title, place: (t) => t.service.reads.connections }, // prettier-ignore
    ...{ route: { view: 'connections' }, at: ['connected-devices'], needs: 'service' },
    words: 'connect add device nas synology qnap truenas firewall opnsense pfsense ipfire unifi switch router ups firmware linux raspberry gerät geräte hinzufügen verbinden', // prettier-ignore
  },
  // Change and projects
  {
    ...{ id: 'change', title: (t) => t.projects.change.title, route: { view: 'change' } },
    cluster: true,
    words: 'plan upgrade extend replace umbau ändern erweitern ersetzen osd disk',
  },
  {
    ...{ id: 'nic-names', title: (t) => t.guided.nics.title, place: (t) => t.app.topBar.change },
    ...{ route: { view: 'nic-names' }, cluster: true },
    words: 'nic nic0 names pinning pin pve-network-interface-pinning interface interfaces enp eno rename umbenennen namen netzwerkkarten schnittstellen festlegen', // prettier-ignore
  },
  {
    ...{ id: 'projects', title: (t) => t.projects.page.title, route: { view: 'projects' } },
    words: 'all list versions undo older deleted alle liste ältere gelöscht versionen',
  },
  {
    ...{ id: 'compare', title: (t) => t.projects.compareView.title, route: { view: 'compare' } },
    words: 'compare projects versions difference vergleichen unterschied',
  },
  {
    ...{ id: 'health', title: (t) => t.health.title, route: { view: 'health' } },
    place: (t) => t.app.topBar.wizard,
    words: 'health findings warnings score risks accepted problems warnungen risiken gesundheit bewertung', // prettier-ignore
  },
  {
    ...{ id: 'guest-table', title: (t) => t.guests.table.title, place: (t) => t.guests.title },
    route: { view: 'guests', table: true },
    words:
      'table overview list compare vms containers lxc tabelle übersicht liste sortieren sort csv',
  },
  // Setting up servers from the app
  {
    ...{ id: 'deploy', title: (t) => t.service.deploy.title, place: (t) => t.app.topBar.deploymentPlan }, // prettier-ignore
    ...{ route: { view: 'deploy' }, needs: 'deploy' },
    words: 'deploy deployment ssh setup server install einrichten bereitstellen installieren',
  },
  {
    ...{ id: 'deploy-auto', title: (t) => t.service.deploy.auto.title, place: (t) => t.service.deploy.title }, // prettier-ignore
    ...{ route: { view: 'deploy' }, at: ['deploy-auto', 'deploy-start'], needs: 'deploy' },
    words: 'iso download image usb stick automatic unattended answer file installer pxe herunterladen automatisch unbeaufsichtigt', // prettier-ignore
  },
  {
    ...{ id: 'deploy-dhcp', title: (t) => t.service.deploy.auto.dhcp.title, place: (t) => t.service.deploy.title }, // prettier-ignore
    ...{ route: { view: 'deploy' }, at: ['deploy-auto', 'deploy-start'], needs: 'deploy' },
    words: 'dhcp server addresses hand out range adressen verteilen',
  },
  // Settings of StrataProx itself
  {
    ...{ id: 'access', title: settings, route: { view: 'access' }, needs: 'service' },
    words: 'settings access zugang einstellungen strataprox login options optionen',
  },
  {
    ...{ id: 'access-users', title: (t) => t.service.access.users.title, place: settings },
    ...{ route: { view: 'access' }, at: ['access-users'], needs: 'admin' },
    words:
      'people user users invite role editor viewer administrator personen benutzer einladen rolle',
  },
  {
    ...{ id: 'access-password', title: (t) => t.service.access.password.title, place: settings },
    ...{ route: { view: 'access' }, at: ['access-password'], needs: 'service' },
    words: 'change password passphrase login passwort kennwort ändern',
  },
  {
    ...{ id: 'access-authenticator', title: (t) => t.service.access.authenticator.title, place: settings }, // prettier-ignore
    ...{ route: { view: 'access' }, at: ['access-authenticator'], needs: 'service' },
    words: '2fa totp two factor phone app qr telefon handy zweiter faktor',
  },
  {
    ...{ id: 'access-recovery', title: (t) => t.service.access.recovery.title, place: settings },
    ...{ route: { view: 'access' }, at: ['access-recovery'], needs: 'service' },
    words: 'recovery codes backup codes lost phone wiederherstellungscodes verloren',
  },
  {
    ...{ id: 'access-certificate', title: (t) => t.service.access.certificate.title, place: settings }, // prettier-ignore
    ...{ route: { view: 'access' }, at: ['access-certificate'], needs: 'admin' },
    words: 'certificate https tls ssl strataprox browser warning zertifikat warnung',
  },
  {
    ...{ id: 'access-sessions', title: (t) => t.service.access.sessions.title, place: settings },
    ...{ route: { view: 'access' }, at: ['access-sessions'], needs: 'service' },
    words: 'session sessions signed in browser sitzung sitzungen angemeldet',
  },
  {
    ...{ id: 'access-records', title: (t) => t.service.access.records.title, place: settings },
    ...{ route: { view: 'access' }, at: ['access-records'], needs: 'service' },
    words: 'audit log login failed attempts anmeldungen protokoll fehlgeschlagen versuche',
  },
];
