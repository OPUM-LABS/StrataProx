// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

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
  ceph?: boolean;
}

export interface SearchPage {
  id: string;
  title: (t: Messages) => string;
  /** The page it is on, or the part of the app; '' = it stands for itself. */
  place?: (t: Messages) => string;
  route: Route;
  /** Its sections, the first there is. */
  at?: string[];
  /** Elements inside of them, before the sections. */
  pick?: string[];
  /** More words, in both languages. */
  words?: string;
  needs?: 'service' | 'deploy' | 'admin' | 'ceph';
  /** Is about a cluster that is there. */
  cluster?: true;
}

const operation = (t: Messages) => t.output.operation.title;
const settings = (t: Messages) => t.service.access.title;

export const SEARCH_PAGES: readonly SearchPage[] = [
  {
    ...{ id: 'home', title: (t) => t.home.title, route: { view: 'home' } },
    words: 'home start overview summary dashboard next step todo what happened startseite übersicht zusammenfassung nächster schritt offen verlauf zuletzt', // prettier-ignore
  },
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
    ...{
      id: 'op-channels',
      title: (t) => t.service.channels.title,
      place: (t) => t.service.access.title,
    },
    ...{ route: { view: 'access' }, at: ['op-channels'], needs: 'admin' },
    words:
      'webhook gotify ntfy apprise slack mattermost discord teams telegram matrix push notification message phone nachricht benachrichtigung telefon handy meldung',
  },
  {
    ...{ id: 'op-mail', title: (t) => t.service.mail.title, place: (t) => t.service.access.title },
    ...{ route: { view: 'access' }, at: ['op-mail'], needs: 'admin' },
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
    words: 'docker image images outdated old container openssl veraltet cve cves vulnerability vulnerabilities holes scanner exploit kev patch updates lücken schwachstellen sicherheitslücken', // prettier-ignore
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
    ...{ id: 'handover', title: (t) => t.output.export.handover.title, place: (t) => t.output.view.stages.export.title }, // prettier-ignore
    ...{ route: { view: 'output', tab: 'export' }, at: ['plan-handover'] },
    words: 'failover test tests acceptance record sign signed customer open points übergabe protokoll abnahme unterschrift unterschreiben kunde offene punkte ausfall testen', // prettier-ignore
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
    ...{ id: 'status', title: (t) => t.output.operation.lastRead, place: (t) => t.output.operation.today }, // prettier-ignore
    ...{ route: { view: 'operation' }, at: ['op-health'], cluster: true },
    words: 'cluster health status ceph quorum gesundheit zustand',
  },
  {
    ...{ id: 'op-memory', title: (t) => t.output.operation.memory.title, place: (t) => t.servers.title }, // prettier-ignore
    ...{ route: { view: 'servers' }, at: ['op-memory'], cluster: true },
    words: 'swap ram memory full speicher arbeitsspeicher voll',
  },
  {
    ...{ id: 'history', title: (t) => t.service.history.title, place: (t) => t.output.operation.today }, // prettier-ignore
    ...{ route: { view: 'operation' }, at: ['history'], needs: 'service', cluster: true },
    words: 'nightly read schedule time zone night trend wear what changed days verlauf zeitplan uhrzeit nacht nächtlich auslesen entwicklung', // prettier-ignore
  },
  {
    ...{ id: 'op-access', title: (t) => t.guided.access.title, place: (t) => t.security.title }, // prettier-ignore
    ...{ route: { view: 'security' }, at: ['op-access'], cluster: true },
    words: 'permission users groups roles tokens accounts who may berechtigung berechtigungen rechte benutzer gruppen rollen konten', // prettier-ignore
  },
  {
    ...{ id: 'check', title: (t) => t.output.operation.against, place: operation, cluster: true },
    route: { view: 'check' },
    words: 'compare differences drift check against vergleichen unterschiede abweichung',
  },
  {
    // Whoever has a cluster already looks for the words, not for the name of the page (round 29).
    ...{ id: 'import', title: (t) => t.projects.importCluster.title, route: { view: 'import' } },
    words: 'runs already running existing cluster take over import läuft schon läuft bereits bestehend vorhanden übernehmen importieren', // prettier-ignore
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
  {
    ...{ id: 'services', title: (t) => t.services.title, place: (t) => t.guests.title },
    route: { view: 'services' },
    words: 'service application app erp mail group vms belong together dependency dependencies start order boot order startup shutdown who to call contact owner responsible vapp dienst dienste anwendung zusammen abhängigkeit startreihenfolge reihenfolge anrufen zuständig kontakt', // prettier-ignore
  },
  {
    ...{ id: 'moves', title: (t) => t.moves.title, place: (t) => t.guests.title },
    route: { view: 'moves' },
    words: 'exchange sql appliance dongle usb licence move migration vmware esxi vcenter vsphere broadcom rvtools hyper-v hyperv import p2v v2v ova ovf vmdk vhdx domain controller dc active directory bitlocker tpm mac address checkpoint snapshot generation failover cluster replica dongle usb exchange evening wave umzug umziehen migrieren domänencontroller mac-adresse prüfpunkt wiederherstellungsschlüssel abend welle', // prettier-ignore
  },
  {
    ...{ id: 'moves-help', title: (t) => t.moves.help.title, place: (t) => t.trouble.title },
    ...{ route: { view: 'moves' }, at: ['moves-help'] },
    words: 'virtio-win iso cd drivers inaccessible boot device blue screen bluescreen bsod does not boot start driver virtio scsi sata uefi shell slow no network activation clock after migration langsam startet nicht treiber kein netz aktivierung uhr nach umzug', // prettier-ignore
  },
  {
    ...{ id: 'ceph', title: (t) => t.ceph.title, place: operation, needs: 'ceph', cluster: true },
    route: { view: 'ceph' },
    words: 'ceph osd osds pool pools pg pgs placement group latency commit apply slow disk full fill usage iops throughput balancer health numbers speicher disk disks voll langsam zahlen belegung kopien', // prettier-ignore
  },
  // When something breaks
  {
    ...{
      id: 'trouble',
      title: (t) => `${t.trouble.rail}: ${t.trouble.title}`,
      place: operation,
      cluster: true,
    },
    route: { view: 'trouble' },
    words: 'emergency help down offline broken broke work working mail email problem crash crashes crashed hangs slow stops unreachable reach respond troubleshoot error failure outage server guest vm network storage notfall hilfe ausgefallen kaputt geht defekt problem absturz hängt langsam erreichbar störung fehler', // prettier-ignore
  },
  {
    ...{ id: 'trouble-now', title: (t) => t.trouble.live.title, place: (t) => t.trouble.title },
    ...{ route: { view: 'trouble' }, at: ['trouble-now'], needs: 'service', cluster: true },
    words: 'live now status look check diagnose health running just now jetzt gerade nachschauen zustand diagnose prüfen', // prettier-ignore
  },
  {
    ...{
      id: 'trouble-slow',
      title: (t) => t.engine.report.emergency.cases.slow,
      place: (t) => t.trouble.title,
    },
    ...{ route: { view: 'trouble' }, at: ['trouble-slow'], cluster: true },
    words: 'slow slowness performance latency lag laggy io delay iowait pressure slow ops bottleneck sluggish cpu load langsam träge lahm ruckelt leistung latenz verzögerung engpass auslastung', // prettier-ignore
  },
  {
    ...{ id: 'trouble-off-on', title: (t) => t.trouble.offOn, place: (t) => t.trouble.title },
    ...{ route: { view: 'trouble' }, at: ['trouble-off-on'], cluster: true },
    words: 'shutdown shut down power off on failure outage start order reboot all stromausfall herunterfahren ausschalten einschalten abschalten strom', // prettier-ignore
  },
  {
    ...{ id: 'trouble-sheet', title: (t) => t.trouble.sheet, place: (t) => t.trouble.title },
    ...{ route: { view: 'trouble' }, at: ['trouble-sheet'], cluster: true },
    words: 'emergency sheet paper print pdf hang up notfallblatt papier aushang',
  },
  {
    ...{
      id: 'trouble-addresses',
      title: (t) => t.trouble.addresses,
      place: (t) => t.trouble.title,
    },
    ...{ route: { view: 'trouble' }, at: ['trouble-addresses'], cluster: true },
    words:
      'login log in web interface gui url address realm root anmelden weboberfläche adresse vcenter',
  },
  {
    ...{ id: 'bring-back', title: (t) => t.trouble.back.title, place: (t) => t.output.operation.loss }, // prettier-ignore
    ...{ route: { view: 'bring-back' }, cluster: true },
    words: 'restore recover undelete delete deleted file files folder single vm guest older version previous snapshot rollback backup datei dateien ordner gelöscht gelöschte wiederherstellen zurückholen einzelne', // prettier-ignore
  },
  {
    ...{ id: 'backup-server', title: (t) => t.wizard.backup.server.title, place: (t) => t.output.operation.loss }, // prettier-ignore
    ...{ route: { view: 'loss' }, at: ['backup-server'], cluster: true },
    words:
      'pbs dedup deduplication deduplizierung prune verify sync gc garbage collection namespace',
  },
  {
    ...{ id: 'guest-backups', title: (t) => t.wizard.backup.stored.title, place: (t) => t.output.operation.loss }, // prettier-ignore
    ...{ route: { view: 'loss' }, at: ['guest-backups'], cluster: true },
    words:
      'now back up make run manually backup media jetzt sichern machen last newest backup when date of a vm guest damaged verified sound letztes neustes backup wann',
  },
  {
    ...{ id: 'guest-new', title: (t) => t.guests.list.createVm, place: (t) => t.guests.title },
    route: { view: 'guests' },
    words:
      'new vm create make virtual machine container lxc guest plan neue neuer vm erstellen anlegen gast',
  },
  {
    ...{ id: 'prepared', title: (t) => t.projects.change.prepared.title, place: (t) => t.app.topBar.change }, // prettier-ignore
    ...{ route: { view: 'change' }, at: ['change-prepared'], cluster: true },
    words:
      'prepare next change queue draft stage later second parallel vorbereiten nächste entwurf warteschlange später',
  },
  // The common changes, by what people call them
  {
    ...{ id: 'maintenance', title: (t) => t.guided.maintenance.card, place: (t) => t.app.topBar.change }, // prettier-ignore
    ...{ route: { view: 'change' }, at: ['change-quick'], cluster: true },
    pick: ['[data-change-card="maintenance"]'],
    words: 'maintenance mode evacuate empty drain server host migrate move vm vms live migration vmotion wartung wartungsmodus leeren räumen verschieben', // prettier-ignore
  },
  {
    ...{ id: 'repair-disk', title: (t) => t.projects.change.kinds.osd, place: (t) => t.projects.change.failedTitle }, // prettier-ignore
    ...{ route: { view: 'change' }, at: ['change-failed'], cluster: true },
    pick: ['[data-change-card="osd"]', '[data-change-card="boot-disk"]'],
    words:
      'failed dead broken disk drive ssd osd replace swap defekte kaputte tote disk festplatte ersetzen tauschen',
  },
  {
    ...{ id: 'repair-server', title: (t) => t.projects.change.kinds.server, place: (t) => t.projects.change.failedTitle }, // prettier-ignore
    ...{ route: { view: 'change' }, at: ['change-failed'], cluster: true },
    pick: ['[data-change-card="server"]'],
    words: 'dead failed broken replace server host toter defekter kaputter server ersetzen',
  },
  {
    ...{ id: 'swap-server', title: (t) => t.projects.change.quick['swap-server'], place: (t) => t.projects.change.quickTitle }, // prettier-ignore
    ...{ route: { view: 'change' }, at: ['change-quick'], cluster: true },
    pick: ['[data-change-card="swap-server"]'],
    words:
      'replace exchange swap old server that still runs new hardware ersetzen austauschen alten server',
  },
  {
    ...{ id: 'add-server', title: (t) => t.projects.change.quick['add-server'], place: (t) => t.projects.change.quickTitle }, // prettier-ignore
    ...{ route: { view: 'change' }, at: ['change-quick'], cluster: true },
    pick: ['[data-change-card="add-server"]'],
    words:
      'new add another fourth server node host extend neuer weiterer server hinzufügen erweitern',
  },
  {
    ...{ id: 'remove-server', title: (t) => t.projects.change.quick['remove-server'], place: (t) => t.projects.change.quickTitle }, // prettier-ignore
    ...{ route: { view: 'change' }, at: ['change-quick'], cluster: true },
    pick: ['[data-change-card="remove-server"]'],
    words: 'remove delete server node host decommission entfernen ausbauen',
  },
  {
    ...{ id: 'add-storage', title: (t) => t.projects.change.quick.storage, place: (t) => t.projects.change.quickTitle }, // prettier-ignore
    ...{ route: { view: 'change' }, at: ['change-quick'], cluster: true },
    pick: ['[data-change-card="storage"]'],
    words:
      'new add storage datastore lun nfs iscsi nas san more space neuer speicher hinzufügen platz',
  },
  {
    ...{ id: 'more-hardware', title: (t) => t.projects.change.quick.hardware, place: (t) => t.projects.change.quickTitle }, // prettier-ignore
    ...{ route: { view: 'change' }, at: ['change-quick'], cluster: true },
    pick: ['[data-change-card="hardware"]'],
    words:
      'more add memory ram cpu network card nic upgrade hardware mehr arbeitsspeicher einbauen',
  },
  {
    ...{ id: 'servers', title: (t) => t.servers.title, place: operation, cluster: true },
    route: { view: 'servers' },
    words: 'nodes hosts ip address version serial load alle server adressen auslastung',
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
    words:
      'last week yesterday earlier restore letzte woche gestern früher all list versions undo older deleted snapshot snapshots undo wrong alle liste rückgängig falsch ältere gelöscht versionen',
  },
  {
    ...{ id: 'help', title: (t) => t.output.docs.help.title, place: (t) => t.output.docs.title },
    ...{ route: { view: 'docs' }, at: ['docs-set-help'] },
    words:
      'who helps contact contacts phone number call responsible deputy support emergency sheet safe passwords kept spare wer hilft kontakt kontakte telefon nummer anrufen verantwortlich stellvertretung notfallblatt notfall tresor passwörter ersatzteile',
  },
  {
    ...{ id: 'approval', title: (t) => t.output.docs.approval.title, place: (t) => t.output.docs.title }, // prettier-ignore
    ...{ route: { view: 'docs' }, at: ['docs-approval'] },
    words: 'approve approval sign release warranty responsibility liability freigabe freigeben gewähr garantie verantwortung haftung unterschrift geprüft', // prettier-ignore
  },
  {
    ...{ id: 'customers', title: (t) => t.customers.title, route: { view: 'customers' } },
    needs: 'service',
    words:
      'customer client tenant company logo report overview kunde kunden mandant firma logo bericht übersicht',
  },
  {
    ...{ id: 'files', title: (t) => t.files.title, place: (t) => t.app.topBar.documentation },
    ...{ route: { view: 'files' }, needs: 'service' },
    words:
      'file files document documents upload attachment repository delivery note contract signed scan pdf photo picture datei dateien dokument dokumente ablage hochladen anhang lieferschein vertrag unterschrieben foto bild',
  },
  {
    ...{ id: 'snippets', title: (t) => t.snippets.title, place: (t) => t.app.topBar.documentation },
    ...{ route: { view: 'snippets' }, needs: 'service' },
    words:
      'snippet snippets command commands script scripts pastebin paste cheat sheet shell bash placeholder befehl befehle skript skripte vorlage spickzettel platzhalter merken',
  },
  {
    ...{ id: 'compare', title: (t) => t.projects.compareView.title, route: { view: 'compare' } },
    words: 'compare projects versions difference vergleichen unterschied',
  },
  {
    ...{ id: 'health', title: (t) => t.health.title, route: { view: 'health' } },
    place: (t) => t.app.topBar.wizard,
    words: 'single point of failure spof weak schwachstelle ausfallpunkt health findings warnings score risks accepted problems warnungen risiken gesundheit bewertung', // prettier-ignore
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
    words: 'boot disks iso download image usb stick automatic unattended answer file installer pxe herunterladen automatisch unbeaufsichtigt', // prettier-ignore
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
    ...{ id: 'access-start', title: (t) => t.startValues.title, place: settings },
    ...{ route: { view: 'access' }, at: ['access-start'], needs: 'admin' },
    words: 'names naming convention pattern hostname prefix domain ntp company namen namenskonvention muster präfix vorgaben standard firma zeitserver', // prettier-ignore
  },
  {
    ...{ id: 'access-branding', title: (t) => t.branding.title, place: settings },
    ...{ route: { view: 'access' }, at: ['access-branding'], needs: 'admin' },
    words: 'own logo licence license branding brand corporate colour color company report documents support lizenz firmenlogo eigenes farbe briefkopf unterstützen', // prettier-ignore
  },
  {
    ...{ id: 'backups', title: (t) => t.selfBackup.title, place: settings },
    ...{ route: { view: 'backups' }, needs: 'admin' },
    words:
      'backup restore strataprox itself own data export passphrase retention schedule sftp copy sichern sicherung zurückspielen wiederherstellen aufbewahrung zeitplan passphrase kopie',
  },
  {
    ...{ id: 'log', title: (t) => t.journal.title, place: settings, route: { view: 'log' } },
    ...{ at: ['journal'], needs: 'admin' },
    words:
      'audit log journal activity history who did what user actions protokoll verlauf wer hat was gemacht aktivität benutzer',
  },
  {
    ...{ id: 'access-users', title: (t) => t.service.access.users.title, place: settings },
    ...{ route: { view: 'access' }, at: ['access-users'], needs: 'admin' },
    words:
      'second admin administrator add user another person account zweiter admin weiteren benutzer hinzufügen konto people user users invite role editor viewer administrator personen benutzer einladen rolle',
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
    ...{ id: 'access-version', title: (t) => t.version.title, place: settings },
    ...{ route: { view: 'access' }, at: ['access-version'], needs: 'admin' },
    words: 'version update upgrade newer newest release build aktualisieren aktualisierung neuere neuste', // prettier-ignore
  },
  {
    ...{ id: 'access-sessions', title: (t) => t.service.access.sessions.title, place: settings },
    ...{ route: { view: 'access' }, at: ['access-sessions'], needs: 'service' },
    words: 'session sessions signed in browser sitzung sitzungen angemeldet',
  },
  {
    ...{ id: 'access-records', title: (t) => t.service.access.records.title, place: settings },
    ...{ route: { view: 'access' }, at: ['access-records'], needs: 'service' },
    words: 'login failed attempts anmeldungen protokoll fehlgeschlagen versuche',
  },
];
