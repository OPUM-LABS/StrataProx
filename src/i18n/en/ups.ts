// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { UpsTrouble } from '../../engine/upsGuide.ts';

/** The page that sets up a UPS on running servers (v1.47). */
export const ups = {
  title: 'Set up and repair a UPS',
  intro:
    'For servers that already run. The servers shut down in time when the power fails and the battery runs low. StrataProx only shows the commands; you run them yourself.',
  link: 'Set up and repair the UPS',
  manual: 'NUT manual',
  byPlan: {
    text: 'This cluster uses HA or Ceph, so it has to be told before the servers stop. These files are made for it and do that.',
    choose:
      'First choose the UPS in the design. Then the files and the script for this cluster stand here.',
    go: 'Choose the UPS',
  },
  choose: {
    title: 'Your UPS',
    read: 'Filled in from the servers you read. Check that it is right.',
    planned: 'Filled in from your plan. The host names and addresses must match the real servers.',
    connection: 'How do the servers hear from the UPS?',
    usb: 'USB cable',
    usbText:
      'One server has the cable and tells the others. Needs nothing extra. While that server is off, the others know nothing of the UPS.',
    network: 'Network card in the UPS',
    networkText:
      'Every server asks the UPS itself (SNMP), so none depends on another. The UPS needs a network card, and the switch must be on the UPS too.',
    device: 'NAS or another device',
    deviceText:
      'The UPS is plugged into a Synology, a QNAP or a small computer that tells the servers. None of them depends on another; the device and the switch must be on the UPS too.',
    which: 'Which device?',
    devices: { synology: 'Synology', qnap: 'QNAP', other: 'Other (e.g. Raspberry Pi)' },
    deviceHelp: {
      synology:
        'On the Synology: Control Panel → Hardware & Power → UPS. Turn on UPS support and the network UPS server, and enter the addresses of the Proxmox VE servers as permitted devices. The time before safe mode also decides when the servers shut down.',
      qnap: 'On the QNAP: Control Panel → External Device → UPS. Turn on the network UPS support and enter the addresses of the Proxmox VE servers. The time set there also decides when the servers shut down.',
      other:
        'The device needs a working NUT server: an address in `upsd.conf` that the servers reach, and a user with `upsmon secondary` in `upsd.users`.',
    },
    deviceStorage:
      'If guests have disks on this NAS, it must run longer than the servers. Allow enough time there for them to shut down.',
    alternatives:
      'All three ways use Network UPS Tools (NUT). For APC, apcupsd is a simpler choice, and some makers have programs of their own, such as PowerPanel from CyberPower. Use only one of them per server; this page does not cover them.',
    deviceAddress: 'IP address of the device',
    kind: 'What is it?',
    ups: 'UPS',
    upsText: 'APC, Eaton, CyberPower and others that NUT knows.',
    station: 'EcoFlow power station',
    stationText: 'River 3 Plus and others that report as a UPS by USB.',
    stationNote:
      'Debian 13 has NUT 2.8.1, which does not know these devices yet. With the settings used here it reads the state and charge of a River 3 Plus; the shutdown itself has not been tested. The servers shut down at 40 % instead of 20 %, because such a device can switch off at the discharge limit set in its app. Set that limit well below 40 %.',
    at: 'Server with the USB cable',
    on: 'Servers that get their power from this UPS',
    name: 'Name of the UPS in NUT',
    nameHint: 'Letters, digits, - and _. If NUT already knows the UPS, use the name it has there.',
    nameError: 'Only letters, digits, - and _, starting with a letter or digit.',
    address: 'IP address of the UPS',
    addressError: 'Enter an IPv4 address, e.g. 10.10.10.40.',
    noDevice: 'Enter the IP address of the device above. The commands then appear here.',
    noAddress: 'Enter the IP address of the UPS above. The commands then appear here.',
    noIp: (hosts: string) =>
      `The address of ${hosts} is not known. Replace the text in angle brackets.`,
  },
  setup: {
    title: 'Set it up',
    safe: 'Each block checks that it runs on the right server and saves the old settings in /root first. Passwords stay on the servers and are not shown.',
    runOn: 'Run as root on',
    runOnEach: 'Run as root on each of',
    done: 'Works already',
    setup: (host: string) => `Connect ${host} to the UPS`,
    setupText:
      'Installs NUT and sets it up. If NUT already knows a UPS there, the block stops and changes nothing. At the end it should say `OL`.',
    others: 'Connect the other servers',
    othersText: (hosts: string) =>
      `Creates a login for ${hosts}, installs the NUT client there over SSH and replaces its settings. You can run it again, for example after a failed try.`,
    othersResult: (n: number) =>
      `At the end it should list ${n} addresses: the server itself and the others.`,
    othersFirewall:
      'If one is missing and the Proxmox VE firewall is on, allow TCP port 3493 between the servers.',
    powerBack:
      'The UPS is not switched off at the end, as servers that are still shutting down would lose power. If mains power returns before its battery is empty, you may have to turn the servers on by hand.',
    network: 'Connect every server to the UPS',
    device: 'Connect every server to the device',
    deviceText:
      'Installs the NUT client and asks for the login of the device. A Synology or QNAP has a fixed one, which is suggested in brackets: just press Enter. At the end it should say `OL`, with no error below it.',
    deviceBack:
      'If mains power returns before the battery is empty, you may have to turn the servers on by hand.',
    networkText:
      'In the settings of the UPS, allow SNMP v1 reads from the servers. The block asks for the SNMP community, which works like a password for reading. At the end it should say `OL`.',
  },
  trouble: {
    title: 'When something does not work',
    check:
      'This shows the state of NUT. It changes nothing and hides the password. Compare the output with the problems below.',
    run: 'Run as root',
    onServer: (host: string) => `on ${host}`,
    onAffected: 'on the server concerned',
    onEach: 'on the server that asks the UPS',
    items: {
      twice: {
        title: 'The driver keeps restarting or exists twice',
        sign: 'A service `nut-driver@MD5_…` is listed next to the one with the name of the UPS.',
        text: 'Both want the same UPS, and only one can have it. The second one appears when the settings change while the first is blocked (masked). This removes it.',
      },
      denied: {
        title: 'The login is refused',
        sign: 'The log says `ERR ACCESS-DENIED`.',
        text: 'The password in `upsmon.conf` does not match the one in `upsd.users`. This sets a new one in both. Anything else that uses the same login needs the new one too. If another server is refused, run “Connect the other servers” again instead.',
      },
      rights: {
        title: 'The driver does not find the UPS',
        sign: 'The log says `insufficient permissions`, `No matching HID UPS found` or `Driver not connected`.',
        text: 'Often NUT may not open the USB device yet, because it was plugged in before NUT was installed. This applies the rights again. If it does not help, unplug the cable and plug it back in.',
      },
      empty: {
        title: 'The list of servers is empty or incomplete',
        sign: '`upsc -c` lists fewer servers than expected, though the state is `OL`.',
        text: 'A server can take some seconds to log in. The line “Init SSL without certificate database” is harmless. This starts the services again; if the list stays empty, look for `ACCESS-DENIED` in the log. If only another server is missing, check the firewall (TCP port 3493).',
      },
      silent: {
        title: 'The device does not answer',
        sign: '`upsc` says `Connection failure` or nothing at all.',
        text: 'This tests whether the server reaches the NUT server of the device. If not, turn the network UPS server on there and check its firewall (TCP port 3493) and the address.',
      },
      refused: {
        title: 'The device refuses the server',
        sign: '`ERR ACCESS-DENIED` or `Access denied`.',
        text: 'The address of this server is missing in the list of permitted devices, or the login is wrong. Correct the list on the device, or run the block above again and enter the right login.',
      },
      apcupsd: {
        title: 'apcupsd waits for an old UPS',
        sign: '`apcaccess status` says `COMMLOST`.',
        text: 'The server does not shut down with the new UPS. This switches apcupsd off; its settings stay. Then set the server up as above.',
      },
      old: {
        title: 'The old UPS is still plugged in by USB',
        sign: 'The values shown are those of the old UPS.',
        text: 'NUT takes the first UPS it finds. Unplug the cable of the old one. To keep both, this lists them; write the `serial` of the right one in `ups.conf`.',
      },
    } satisfies Record<UpsTrouble, { title: string; sign: string; text: string }>,
  },
  test: {
    title: 'Test it',
    steps: [
      'Make sure the battery is well charged.',
      'Run the command below. It shows the state every 5 seconds until you press Ctrl+C.',
      'Unplug the UPS from the wall socket, not the servers. `ups.status` changes from `OL` (mains) to `OB` (battery).',
      'Plug it back in after about a minute. It should say `OL` again, and no server should have shut down.',
    ],
    low: 'If it says `LB` (battery low), the servers start to shut down.',
    limits:
      'This shows that a power failure is noticed, not that the servers shut down. To test that too, let the battery run down to its limit once, at a time when all servers may be off, and watch that each one shuts down completely.',
  },
  shell: {
    wrongServer: (hosts: string) => `Wrong server: run this on ${hosts}. Nothing was changed.`,
    exists: 'NUT already knows a UPS here. Nothing was changed.',
    missing: (name: string) => `NUT does not know ${name} here yet. Nothing was changed.`,
    noUser: 'No matching login found in upsd.users. Nothing was changed.',
    user: 'User on the device',
    password: 'Password',
    noLogin: 'User or password is missing. Nothing was changed.',
    open: 'Port 3493 answers',
    closed: 'Port 3493 does not answer',
    community: 'SNMP community of the UPS [public]:',
  },
};
