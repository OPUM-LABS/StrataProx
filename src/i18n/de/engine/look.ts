// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { look as en } from '../../en/engine/look.ts';
import type { Translation } from '../../types.ts';

/** Deutsche Texte — Namensraum "engine.look" (engine/lookNow.ts). */
export const look: Translation<typeof en> = {
  offline: (hosts) => `Aus oder für den Cluster nicht erreichbar: ${hosts}`,
  offlineTodo:
    'Schau auf seinen Bildschirm oder die Fernwartung. Der Fall „Ein Server“ sagt, wie es weitergeht.',
  mute: (hosts) => `Gibt keine Antwort, obwohl der Cluster ihn noch sieht: ${hosts}`,
  muteTodo:
    'Er ist vielleicht überlastet, oder sein Speicher hängt. Versuch, seine Weboberfläche zu öffnen.',
  allAnswer: (n) => (n === 1 ? 'Der Server antwortet.' : `Alle ${n} Server antworten.`),
  quorate: 'Der Cluster hat eine Mehrheit.',
  notQuorate: 'Der Cluster hat keine Mehrheit: Nichts lässt sich starten oder ändern.',
  notQuorateTodo: 'Bring die fehlenden Server zurück, oder prüf das Netzwerk zwischen ihnen.',
  ha: (n) =>
    n === 1
      ? 'Die Hochverfügbarkeit hat Mühe mit 1 Gast.'
      : `Die Hochverfügbarkeit hat Mühe mit ${n} Gästen.`,
  haTodo: 'Schau den Gast in Proxmox VE an, unter Rechenzentrum → HA.',
  task: {
    backup: (host, id, minutes) =>
      `Auf ${host} läuft ein Backup${id ? ` (${id})` : ''}${ago(minutes)}.`,
    restore: (host, id, minutes) =>
      `Auf ${host} läuft eine Wiederherstellung${id ? ` (${id})` : ''}${ago(minutes)}.`,
    move: (host, id, minutes) =>
      `Auf ${host} zieht ein Gast oder eine Disk um${id ? ` (${id})` : ''}${ago(minutes)}.`,
    copy: (host, id, minutes) =>
      `Auf ${host} wird eine Disk kopiert${id ? ` (${id})` : ''}${ago(minutes)}.`,
    updates: (host, _id, minutes) => `${host} sucht nach Updates${ago(minutes)}.`,
  },
  taskTodo: 'Das macht alles langsamer und hört von selbst auf.',
  cpu: (host, percent) => `${host}: Die CPU ist zu ${percent} % ausgelastet.`,
  cpuTodo: 'Schau, welcher Gast so viel braucht, oder verschieb einen auf einen anderen Server.',
  ram: (host, gb) => `${host}: Nur noch ${gb} GB RAM sind frei.`,
  ramTodo:
    'Fahr einen Gast herunter, der warten kann, oder verschieb einen auf einen anderen Server. Gib den Gästen später weniger RAM.',
  swapping: (host, mb) =>
    `${host} verschiebt ${mb} MB pro Sekunde zwischen RAM und Swap, hat also zu wenig RAM.`,
  loadGood: 'CPU und RAM reichen.',
  disk: (host, name, ms) => `${host}: Die Disk ${name} braucht ${ms} ms für jeden Zugriff.`,
  diskTodo:
    'Sie hat zu viel zu tun, oder sie stirbt. Ihr Zustand steht in Proxmox VE unter dem Server → Disks.',
  stuck: (host, names) => `${host}: Diese hängen und warten auf eine Disk: ${names}.`,
  stuckTodo:
    'Ein Speicher antwortet ihnen nicht. Finde heraus, welcher, bevor du etwas neu startest.',
  disksGood: 'Die Disks antworten schnell, und nichts hängt.',
  storageOff: (host, name) => `${host}: Der Speicher ${name} ist nicht da.`,
  storageOffTodo: 'Prüf das Gerät dahinter und das Netzwerk dorthin.',
  storagesMute: (hosts) => `Die Speicher gaben nicht rechtzeitig Antwort: ${hosts}`,
  full: (name, percent) => `Der Speicher ${name} ist zu ${percent} % voll.`,
  fullTodo: 'Lösch, was niemand braucht, etwa alte Backups und ISO-Dateien, oder vergrössere ihn.',
  storagesGood: 'Alle Speicher sind da, und keiner ist fast voll.',
  ceph: (status) => `Ceph meldet ${status}.`,
  cephTodo: 'Was es sagt, steht darunter. Starte jetzt keinen Server neu.',
  cephRepairs: (percent) =>
    `Ceph repariert gerade${percent ? `: ${percent} % der Daten fehlt eine Kopie` : ''}.`,
  cephRepairsTodo:
    'Bis es fertig ist, ist alles langsamer. Zieh keine Disk und starte keinen Server neu.',
  osd: (id, host, ms, usual) =>
    `Die Disk osd.${id}${host ? ` in ${host}` : ''} braucht ${ms} ms, die anderen etwa ${usual}.`,
  osdTodo:
    'Das ist oft eine sterbende Disk, und sie hält alles auf. Prüf ihren Zustand und ersetz sie.',
  cephGood: 'Ceph ist gesund, und seine Disks sind etwa gleich schnell.',
  zfs: (host, pool, state) =>
    `${host}: Der ZFS-Pool ${pool} hat ein Problem${state ? ` (${state})` : ''}.`,
  zfsTodo:
    'Wahrscheinlich ist eine Disk defekt. Der Fall „Eine Daten-Disk“ sagt, wie es weitergeht.',
  scrub: (host, pool) => `${host}: ZFS prüft gerade den Pool ${pool} (Scrub).`,
  resilver: (host, pool) =>
    `${host}: ZFS kopiert die Daten des Pools ${pool} auf eine neue Disk (Resilver).`,
  log: (host) =>
    `${host} hat in den letzten 2 Stunden Fehler von Disks, Verbindungen oder Speicher gemeldet.`,
  logTodo: 'Eine Disk oder ein Kabel, das hier genannt ist, ist wahrscheinlich die Ursache.',
  hog: (name, host, used, all) => `${name} braucht ${used} der ${all} CPU-Threads von ${host}.`,
  hogTodo: 'Frag, wer dafür zuständig ist, ob du den Gast stoppen darfst.',
};

function ago(minutes: number | null): string {
  if (minutes === null) return '';
  if (minutes < 1) return ', eben begonnen';
  return minutes < 120 ? `, seit ${minutes} Min.` : `, seit ${Math.round(minutes / 60)} Stunden`;
}
