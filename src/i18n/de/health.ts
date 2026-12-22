import type { health as en } from '../en/health.ts';
import type { Translation } from '../types.ts';

const WAS = { critical: 'kritisch', warning: 'Warnung', info: 'Empfehlung' } as const;

export const health: Translation<typeof en> = {
  sidebar: {
    ariaLabel: 'Zustand der Architektur',
    title: 'Architektur-Zustand',
    criticalCount: (n) => `${n} kritisch`,
    warningCount: (n) => `${n} ${n === 1 ? 'Warnung' : 'Warnungen'}`,
    tipCount: (n) => `${n} ${n === 1 ? 'Tipp' : 'Tipps'}`,
    acceptedCount: (n) => `${n} akzeptiert`,
    thisStep: 'Dieser Schritt',
    thisStepClear: 'In diesem Schritt ist nichts zu tun.',
    otherSteps: (critical, warnings) =>
      `Andere Schritte: ${[critical && `${critical} kritisch`, warnings && `${warnings} ${warnings === 1 ? 'Warnung' : 'Warnungen'}`].filter(Boolean).join(', ')}`,
    allClear: 'Keine offenen kritischen Probleme oder Warnungen.',
    ports: 'Ports pro Server',
    portsHint:
      'Zahl und Breite = Geschwindigkeit in Gbit/s. Die Farben sind die der Live-Topologie: was ein Port trägt.',
    portUnused: 'nicht genutzt',
    portLost: 'im simulierten Ausfall verloren',
    lostLegend: (what) => `Rot: was „${what}“ lahmlegt`,
    rdmaLegend: 'RDMA (RoCE v2)',
    hbaLegend: (speed) => `SAN über HBA (${speed})`,
    portTitle: (name, speed, carries) => `${name} · ${speed} · ${carries}`,
    portsRow: (host, ports) => `${host}: ${ports}`,
    groupCritical: 'Kritisch',
    groupWarnings: 'Warnungen',
    groupAccepted: 'Akzeptierte Risiken',
    groupUnknown: 'Nicht bekannt',
    unknownHint:
      'Das sagen die Server nicht, darum zählt es nicht beim Zustandswert. Ändere die Einstellung oder sag, dass sie stimmt.',
    groupRecommendations: 'Empfehlungen',
    withCount: (title, n) => `${title} (${n})`,
    passedChecks: (n) => `Bestandene Prüfungen (${n})`,
    clusterFacts: 'Cluster-Daten',
    facts: {
      topology: 'Topologie',
      nodeCluster: (n) => `Cluster mit ${n} Knoten`,
      standalone: 'Einzelner Knoten',
      corosyncVotes: 'Corosync-Stimmen',
      votesInclQDevice: (n) => `${n} (inkl. QDevice)`,
      quorum: 'Quorum',
      votes: (n) => `${n} ${n === 1 ? 'Stimme' : 'Stimmen'}`,
      toleratedFailures: 'Tolerierte Knotenausfälle',
      haCapable: 'HA-fähig',
      nicsPerNode: 'NICs pro Knoten',
      primaryStorage: 'Primärer Speicher',
    },
  },
  card: {
    showAll: (n) => `Alle ${n} anzeigen`,
    showLess: 'Weniger anzeigen',
    acceptedOn: (date, severity) => `Akzeptiert am ${date} · vorher ${WAS[severity]}`,
    acceptanceVoided:
      'Die frühere Risikoakzeptanz gilt nicht mehr – die Eingaben hinter diesem Befund haben sich geändert.',
    acceptanceVoidedCritical:
      'Die frühere Risikoakzeptanz gilt nicht mehr – kritische Befunde lassen sich nicht akzeptieren.',
    mustFix: 'Kritisch: beheben, nicht akzeptierbar',
    goToSetting: 'Zur Einstellung',
    goToGuests: 'Gäste zeigen',
    readAt: (date) => `Am ${date} von den Servern gelesen`,
    confirm: 'Stimmt so',
    confirmLabel: (title) => `Stimmt so: ${title}`,
    docs: 'Doku',
    acceptRisk: 'Risiko akzeptieren',
    revoke: 'Widerrufen',
  },
  dialog: {
    title: (finding) => `Risiko akzeptieren: ${finding}`,
    justification: 'Begründung',
    justificationHint: '(erforderlich, erscheint in der exportierten Dokumentation)',
    placeholder: 'z. B. Nur Homelab – keine Produktivdaten; Ausfallzeit akzeptabel.',
    understood:
      'Mir ist bewusst, dass diese Konfiguration nicht empfohlen wird und zu Datenverlust oder Ausfallzeit führen kann. Der Befund erscheint erneut, wenn sich die zugehörigen Einstellungen ändern.',
    cancel: 'Abbrechen',
    confirm: 'Risiko akzeptieren',
  },
  score: {
    ariaLabel: (score, verdict) => `Zustandswert ${score} von 100: ${verdict}`,
    caption: 'Zustandswert / 100',
    verdict: {
      critical: 'Kritische Probleme',
      healthy: 'Gesund',
      attention: 'Handlungsbedarf',
      atRisk: 'Gefährdet',
    },
  },
  acceptedRisk: 'Akzeptiertes Risiko',
};
