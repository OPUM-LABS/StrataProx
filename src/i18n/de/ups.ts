// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Translation } from '../types.ts';
import type { ups as en } from '../en/ups.ts';

export const ups: Translation<typeof en> = {
  title: 'USV einrichten und reparieren',
  intro:
    'Für Server, die schon laufen. Sie fahren dann bei einem Stromausfall rechtzeitig herunter, wenn die Batterie zur Neige geht. StrataProx zeigt die Befehle nur; ausführen musst du sie selbst.',
  link: 'USV einrichten und reparieren',
  manual: 'NUT-Handbuch',
  byPlan: {
    text: 'Dieser Cluster nutzt HA oder Ceph und muss deshalb vor dem Stoppen der Server Bescheid bekommen. Diese Dateien sind für ihn gemacht und tun das.',
    choose:
      'Wähl zuerst die USV in der Planung. Dann stehen hier die Dateien und das Skript für diesen Cluster.',
    go: 'Die USV wählen',
  },
  choose: {
    title: 'Deine USV',
    read: 'Ausgefüllt nach den gelesenen Servern. Prüf, ob es stimmt.',
    planned:
      'Ausgefüllt nach deinem Plan. Die Hostnamen und Adressen müssen zu den echten Servern passen.',
    connection: 'Wie hören die Server von der USV?',
    usb: 'USB-Kabel',
    usbText:
      'Ein Server hat das Kabel und sagt es den anderen. Braucht nichts weiter. Ist dieser Server aus, wissen die anderen nichts von der USV.',
    network: 'Netzwerkkarte in der USV',
    networkText:
      'Jeder Server fragt die USV selbst ab (SNMP), keiner hängt von einem anderen ab. Die USV braucht eine Netzwerkkarte, und der Switch muss ebenfalls an der USV hängen.',
    device: 'NAS oder anderes Gerät',
    deviceText:
      'Die USV hängt an einer Synology, einer QNAP oder einem kleinen Rechner, der es den Servern sagt. Keiner hängt von einem anderen ab; das Gerät und der Switch müssen ebenfalls an der USV hängen.',
    which: 'Welches Gerät?',
    devices: { synology: 'Synology', qnap: 'QNAP', other: 'Anderes (z. B. Raspberry Pi)' },
    deviceHelp: {
      synology:
        'Auf der Synology: Systemsteuerung → Hardware & Energie → USV. Schalte die USV-Unterstützung und den Netzwerk-USV-Server ein und trag die Adressen der Proxmox-VE-Server als zugelassene Geräte ein. Die Zeit bis zum abgesicherten Modus bestimmt auch, wann die Server herunterfahren.',
      qnap: 'Auf der QNAP: Systemsteuerung → Externes Gerät → USV. Schalte die Netzwerk-USV-Unterstützung ein und trag die Adressen der Proxmox-VE-Server ein. Die Zeit dort bestimmt auch, wann die Server herunterfahren.',
      other:
        'Das Gerät braucht einen funktionierenden NUT-Server: in `upsd.conf` eine Adresse, die die Server erreichen, und in `upsd.users` einen Benutzer mit `upsmon secondary`.',
    },
    deviceStorage:
      'Liegen Disks von Gästen auf diesem NAS, muss es länger laufen als die Server. Gib ihnen dort genug Zeit zum Herunterfahren.',
    alternatives:
      'Alle drei Wege nutzen Network UPS Tools (NUT). Für APC ist apcupsd eine einfachere Wahl, und manche Hersteller haben eigene Programme, etwa PowerPanel von CyberPower. Nutze pro Server nur eines davon; diese Seite behandelt sie nicht.',
    deviceAddress: 'IP-Adresse des Geräts',
    kind: 'Was ist es?',
    ups: 'USV',
    upsText: 'APC, Eaton, CyberPower und andere, die NUT kennt.',
    station: 'EcoFlow-Powerstation',
    stationText: 'River 3 Plus und andere, die sich per USB als USV melden.',
    stationNote:
      'Debian 13 hat NUT 2.8.1, das diese Geräte noch nicht kennt. Mit den Einstellungen hier liest es Zustand und Ladung einer River 3 Plus; das Herunterfahren selbst ist nicht getestet. Die Server fahren bei 40 % statt 20 % herunter, weil ein solches Gerät beim Entladelimit aus seiner App ausgehen kann. Stell dieses Limit deutlich unter 40 % ein.',
    at: 'Server mit dem USB-Kabel',
    on: 'Server, die ihren Strom von dieser USV bekommen',
    name: 'Name der USV in NUT',
    nameHint:
      'Buchstaben, Ziffern, - und _. Kennt NUT die USV schon, nimm den Namen, den sie dort hat.',
    nameError: 'Nur Buchstaben, Ziffern, - und _, am Anfang ein Buchstabe oder eine Ziffer.',
    address: 'IP-Adresse der USV',
    addressError: 'Gib eine IPv4-Adresse ein, z. B. 10.10.10.40.',
    noDevice: 'Gib oben die IP-Adresse des Geräts ein. Dann erscheinen hier die Befehle.',
    noAddress: 'Gib oben die IP-Adresse der USV ein. Dann erscheinen hier die Befehle.',
    noIp: (hosts) =>
      `Die Adresse von ${hosts} ist nicht bekannt. Ersetze den Text in spitzen Klammern.`,
  },
  setup: {
    title: 'Einrichten',
    safe: 'Jeder Block prüft, ob er auf dem richtigen Server läuft, und sichert zuerst die alten Einstellungen in /root. Passwörter bleiben auf den Servern und werden nicht angezeigt.',
    runOn: 'Als root ausführen auf',
    runOnEach: 'Als root ausführen auf jedem von',
    done: 'Funktioniert schon',
    setup: (host) => `${host} mit der USV verbinden`,
    setupText:
      'Installiert NUT und richtet es ein. Kennt NUT dort schon eine USV, hört der Block auf und ändert nichts. Am Ende sollte `OL` stehen.',
    others: 'Die anderen Server verbinden',
    othersText: (hosts) =>
      `Legt ein Login für ${hosts} an, installiert dort über SSH den NUT-Client und ersetzt seine Einstellungen. Du kannst den Block nochmals ausführen, zum Beispiel nach einem Fehlversuch.`,
    othersResult: (n) => `Am Ende sollten ${n} Adressen stehen: der Server selbst und die anderen.`,
    othersFirewall:
      'Fehlt eine und ist die Firewall von Proxmox VE an, gib den TCP-Port 3493 zwischen den Servern frei.',
    powerBack:
      'Die USV wird am Ende nicht ausgeschaltet, weil Server, die noch herunterfahren, sonst den Strom verlieren. Kommt der Strom zurück, bevor ihre Batterie leer ist, musst du die Server eventuell von Hand einschalten.',
    network: 'Jeden Server mit der USV verbinden',
    device: 'Jeden Server mit dem Gerät verbinden',
    deviceText:
      'Installiert den NUT-Client und fragt nach dem Login des Geräts. Synology und QNAP haben ein festes, es steht als Vorschlag in Klammern: einfach Enter drücken. Am Ende sollte `OL` stehen und darunter kein Fehler.',
    deviceBack:
      'Kommt der Strom zurück, bevor die Batterie leer ist, musst du die Server eventuell von Hand einschalten.',
    networkText:
      'Erlaube in den Einstellungen der USV den Servern das Lesen über SNMP v1. Der Block fragt nach der SNMP-Community, einer Art Passwort zum Lesen. Am Ende sollte `OL` stehen.',
  },
  trouble: {
    title: 'Wenn etwas nicht funktioniert',
    check:
      'Das zeigt den Zustand von NUT. Es ändert nichts und blendet das Passwort aus. Vergleiche die Ausgabe mit den Problemen unten.',
    run: 'Als root ausführen',
    onServer: (host) => `auf ${host}`,
    onAffected: 'auf dem betroffenen Server',
    onEach: 'auf dem Server, der die USV abfragt',
    items: {
      twice: {
        title: 'Der Treiber startet dauernd neu oder ist doppelt da',
        sign: 'Neben dem Dienst mit dem Namen der USV steht ein `nut-driver@MD5_…`.',
        text: 'Beide wollen dieselbe USV, aber nur einer kann sie haben. Der zweite entsteht, wenn sich die Einstellungen ändern, während der erste gesperrt ist (mask). Das entfernt ihn.',
      },
      denied: {
        title: 'Die Anmeldung wird abgelehnt',
        sign: 'Im Log steht `ERR ACCESS-DENIED`.',
        text: 'Das Passwort in `upsmon.conf` passt nicht zu dem in `upsd.users`. Das setzt in beiden ein neues. Was sonst noch dasselbe Login nutzt, braucht auch das neue. Wird ein anderer Server abgelehnt, führ stattdessen „Die anderen Server verbinden“ nochmals aus.',
      },
      rights: {
        title: 'Der Treiber findet die USV nicht',
        sign: 'Im Log steht `insufficient permissions`, `No matching HID UPS found` oder `Driver not connected`.',
        text: 'Oft darf NUT das USB-Gerät noch nicht öffnen, weil es schon vor der Installation eingesteckt war. Das setzt die Rechte neu. Hilft es nicht, zieh das Kabel aus und steck es wieder ein.',
      },
      empty: {
        title: 'Die Liste der Server ist leer oder unvollständig',
        sign: '`upsc -c` zeigt weniger Server als erwartet, obwohl der Zustand `OL` ist.',
        text: 'Ein Server braucht einige Sekunden für die Anmeldung. Die Zeile „Init SSL without certificate database“ ist harmlos. Das startet die Dienste neu; bleibt die Liste leer, such im Log nach `ACCESS-DENIED`. Fehlt nur ein anderer Server, prüf die Firewall (TCP-Port 3493).',
      },
      silent: {
        title: 'Das Gerät antwortet nicht',
        sign: '`upsc` sagt `Connection failure` oder gar nichts.',
        text: 'Das prüft, ob der Server den NUT-Server des Geräts erreicht. Wenn nicht, schalte dort den Netzwerk-USV-Server ein und prüf seine Firewall (TCP-Port 3493) und die Adresse.',
      },
      refused: {
        title: 'Das Gerät lehnt den Server ab',
        sign: '`ERR ACCESS-DENIED` oder `Access denied`.',
        text: 'Die Adresse dieses Servers fehlt in der Liste der zugelassenen Geräte, oder das Login ist falsch. Korrigiere die Liste auf dem Gerät, oder führ den Block oben nochmals aus und gib das richtige Login ein.',
      },
      apcupsd: {
        title: 'apcupsd wartet auf eine alte USV',
        sign: '`apcaccess status` sagt `COMMLOST`.',
        text: 'Der Server fährt mit der neuen USV nicht herunter. Das schaltet apcupsd aus; seine Einstellungen bleiben. Richte den Server danach wie oben ein.',
      },
      old: {
        title: 'Die alte USV steckt noch per USB',
        sign: 'Die angezeigten Werte sind die der alten USV.',
        text: 'NUT nimmt die erste USV, die es findet. Zieh das Kabel der alten aus. Willst du beide behalten, listet das sie auf; trag die `serial` der richtigen in `ups.conf` ein.',
      },
    },
  },
  test: {
    title: 'Testen',
    steps: [
      'Sorge dafür, dass die Batterie gut geladen ist.',
      'Führ den Befehl unten aus. Er zeigt alle 5 Sekunden den Zustand, bis du Ctrl+C drückst.',
      'Zieh den Stecker der USV aus der Steckdose, nicht die der Server. `ups.status` wechselt von `OL` (am Netz) zu `OB` (auf Batterie).',
      'Steck ihn nach etwa einer Minute wieder ein. Es sollte wieder `OL` stehen, und kein Server sollte heruntergefahren sein.',
    ],
    low: 'Steht dort `LB` (Batterie fast leer), beginnen die Server herunterzufahren.',
    limits:
      'Das zeigt, dass ein Stromausfall bemerkt wird, nicht dass die Server herunterfahren. Um auch das zu testen, lass die Batterie einmal bis zu ihrer Grenze leer laufen, wenn alle Server aus sein dürfen, und schau, dass jeder ganz herunterfährt.',
  },
  shell: {
    wrongServer: (hosts) => `Falscher Server: auf ${hosts} ausführen. Nichts wurde geändert.`,
    exists: 'NUT kennt hier schon eine USV. Nichts wurde geändert.',
    missing: (name) => `NUT kennt ${name} hier noch nicht. Nichts wurde geändert.`,
    noUser: 'Kein passendes Login in upsd.users gefunden. Nichts wurde geändert.',
    user: 'Benutzer auf dem Gerät',
    password: 'Passwort',
    noLogin: 'Benutzer oder Passwort fehlt. Nichts wurde geändert.',
    open: 'Port 3493 antwortet',
    closed: 'Port 3493 antwortet nicht',
    community: 'SNMP-Community der USV [public]:',
  },
};
