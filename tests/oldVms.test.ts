// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api } from '../service/api.ts';
import { deedOf } from '../service/deeds.ts';
import { OldVms } from '../service/oldVms.ts';
import { mayAsk } from '../service/roles.ts';
import { certificate } from '../service/tls.ts';
import { parseXml } from '../service/vsphere.ts';
import { parseMoves } from '../src/engine/moves.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { createDefaultConfig } from '../src/model/defaults.ts';
import { asked } from './asked.ts';

/** Made up here: this password opens nothing. */
const PASSWORD = 'only&for<this>"test"';
const dir = mkdtempSync(join(tmpdir(), 'strataprox-old-'));
const cert = certificate(dir, ['localhost']);
const calls: { name: string; body: string; cookie: string }[] = [];
let answersAs: 'vcenter' | 'web' = 'vcenter';

const xml = (name: string, inside: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><soapenv:Body><${name}Response xmlns="urn:vim25">${inside}</${name}Response></soapenv:Body></soapenv:Envelope>`;
const prop = (name: string, val: string, type = 'xsd:string') => `<propSet><name>${name}</name><val xsi:type="${type}">${val}</val></propSet>`; // prettier-ignore
const vm = (id: string, props: string) => `<objects><obj type="VirtualMachine">${id}</obj>${props}</objects>`; // prettier-ignore
const devices = (inside: string) => prop('config.hardware.device', inside, 'ArrayOfVirtualDevice');
const disk = (gb: number) => `<VirtualDevice xsi:type="VirtualDisk"><key>2000</key><backing xsi:type="VirtualDiskFlatVer2BackingInfo"><fileName>[ds1] a/a.vmdk</fileName></backing><capacityInKB>${gb * 1024 * 1024}</capacityInKB></VirtualDevice>`; // prettier-ignore

/** Answers as a vCenter does, as far as it is asked. */
function answer(name: string, body: string): string {
  switch (name) {
    case 'RetrieveServiceContent':
      return xml(name, '<returnval><rootFolder type="Folder">group-d1</rootFolder><propertyCollector type="PropertyCollector">propertyCollector</propertyCollector><viewManager type="ViewManager">ViewManager</viewManager><sessionManager type="SessionManager">SessionManager</sessionManager></returnval>'); // prettier-ignore
    case 'Login':
      return parseXml(body).children[0]!.children[0]!.children[0]!.children.find((c) => c.name === 'password')!.text === PASSWORD // prettier-ignore
        ? xml(name, '<returnval><key>1</key></returnval>')
        : '<?xml version="1.0"?><soapenv:Envelope xmlns:soapenv="x"><soapenv:Body><soapenv:Fault><faultcode>ServerFaultCode</faultcode><faultstring>Cannot complete login due to an incorrect user name or password.</faultstring><detail><InvalidLoginFault xmlns="urn:vim25" xsi:type="InvalidLogin"/></detail></soapenv:Fault></soapenv:Body></soapenv:Envelope>'; // prettier-ignore
    case 'CreateContainerView':
      return xml(name, `<returnval type="ContainerView">${/<type>(\w+)/.exec(body)![1]}</returnval>`); // prettier-ignore
    case 'RetrievePropertiesEx':
      return body.includes('<type>Network</type>')
        ? xml(name, `<returnval><objects><obj type="DistributedVirtualPortgroup">dvportgroup-7</obj>${prop('name', 'LAN &amp; Büro')}</objects></returnval>`) // prettier-ignore
        : xml(
            name,
            `<returnval><token>next</token>${vm(
              'vm-1',
              [
                prop('name', 'web1'),
                prop('config.template', 'false', 'xsd:boolean'),
                prop('config.guestFullName', 'Other Linux'),
                prop('guest.guestFullName', 'Debian GNU/Linux 12 (64-bit)'),
                prop('config.firmware', 'efi'),
                prop('config.hardware.numCPU', '4', 'xsd:int'),
                prop('config.hardware.memoryMB', '6144', 'xsd:int'),
                prop('guest.ipAddress', '192.0.2.21'),
                devices(`${disk(40)}${disk(500)}<VirtualDevice xsi:type="VirtualVmxnet3"><backing xsi:type="VirtualEthernetCardDistributedVirtualPortBackingInfo"><port><portgroupKey>dvportgroup-7</portgroupKey></port></backing><addressType>manual</addressType><macAddress>00:50:56:00:00:01</macAddress></VirtualDevice><VirtualDevice xsi:type="VirtualTPM"/>`), // prettier-ignore
              ].join(''),
            )}</returnval>`,
          );
    case 'ContinueRetrievePropertiesEx':
      return xml(name, `<returnval>${vm('vm-2', prop('name', 'files, old') + prop('config.guestFullName', 'Microsoft Windows Server 2019 (64-bit)') + prop('config.firmware', 'bios') + devices(`${disk(80)}<VirtualDevice xsi:type="VirtualE1000"><backing xsi:type="VirtualEthernetCardNetworkBackingInfo"><deviceName>VM Network</deviceName></backing><addressType>assigned</addressType><macAddress>00:50:56:00:00:02</macAddress></VirtualDevice><VirtualDevice xsi:type="VirtualUSBController"/>`) + prop('snapshot', '<currentSnapshot type="VirtualMachineSnapshot">s2</currentSnapshot><rootSnapshotList><name>a</name><childSnapshotList><name>b</name></childSnapshotList></rootSnapshotList>', 'VirtualMachineSnapshotInfo'))}${vm('vm-3', prop('name', 'template') + prop('config.template', 'true'))}${vm('vm-4', prop('name', 'vCLS-1234'))}</returnval>`); // prettier-ignore
    default:
      return xml(name, '');
  }
}

let server: Server;
let at = '';
let oldVms: OldVms;
const log: string[] = [];
beforeAll(async () => {
  server = createServer({ cert: cert.cert, key: cert.key }, (q, r) => {
    let body = '';
    q.on('data', (c: Buffer) => (body += c.toString()));
    q.on('end', () => {
      if (answersAs === 'web') return r.end('<html><body>Welcome</body></html>');
      const name = parseXml(body).children[0]!.children[0]!.children[0]!.name;
      calls.push({ name, body, cookie: q.headers.cookie ?? '' });
      if (name === 'Login') r.setHeader('Set-Cookie', 'vmware_soap_session="abc"; Path=/; HttpOnly'); // prettier-ignore
      r.setHeader('Content-Type', 'text/xml');
      r.end(answer(name, body));
    });
  });
  await new Promise<void>((r) => server.listen(0, 'localhost', r));
  at = `localhost:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  calls.length = 0;
  log.length = 0;
  answersAs = 'vcenter';
  oldVms = new OldVms(dir, (l) => log.push(l));
});

describe('the list of VMs from vCenter or ESXi', () => {
  it('is read by the page like the one of the command, over several pages', async () => {
    const { proof, trusted } = await oldVms.look('vmware', `https://${at}/ui/`);
    expect(trusted).toBe(false);
    const r = await oldVms.read('vmware', at, proof, 'LAB\\reader', PASSWORD);
    const config = { ...createDefaultConfig() };
    const read = parseMoves('csv' in r ? r.csv : '', config, planNetwork(config));
    expect(read).toMatchObject({ ok: true, skipped: 0 });
    if (!read.ok) return;
    expect(read.moves).toHaveLength(2);
    expect(read.moves[0]).toMatchObject({
      ...{ name: 'web1', os: 'Debian GNU/Linux 12 (64-bit)', firmware: 'uefi', cores: 4 },
      ...{ memoryGb: 6, disks: [40, 500], oldNetwork: 'LAN & Büro', address: '192.0.2.21' },
      ...{ mac: '00:50:56:00:00:01', keepMac: true, tpm: true, usb: false, snapshots: false },
    });
    expect(read.moves[1]).toMatchObject({ name: 'files, old', firmware: 'bios', disks: [80], oldNetwork: 'VM Network', keepMac: false, usb: false, snapshots: true }); // prettier-ignore
  });

  it('only reads, and signs out again', async () => {
    const { proof } = await oldVms.look('vmware', at);
    await oldVms.read('vmware', at, proof, 'reader', PASSWORD);
    const names = calls.map((c) => c.name);
    expect(new Set(names)).toEqual(new Set(['RetrieveServiceContent', 'Login', 'CreateContainerView', 'RetrievePropertiesEx', 'ContinueRetrievePropertiesEx', 'Logout'])); // prettier-ignore
    expect(names.at(-1)).toBe('Logout');
    expect(calls.at(-1)!.cookie).toBe('vmware_soap_session="abc"');
  });

  it('sends the password only to the certificate that was confirmed', async () => {
    const other = Array(32).fill('AA').join(':');
    await expect(oldVms.read('vmware', at, other, 'reader', PASSWORD)).rejects.toThrow('otherHostKey'); // prettier-ignore
    expect(calls).toEqual([]);
  });

  it('says what is wrong, and never the password', async () => {
    const { proof } = await oldVms.look('vmware', at);
    await expect(oldVms.read('vmware', at, proof, 'reader', 'wrong')).rejects.toThrow('password');
    answersAs = 'web';
    await expect(oldVms.read('vmware', at, proof, 'reader', PASSWORD)).rejects.toThrow('noVsphere');
    await expect(oldVms.look('vmware', 'localhost:1')).rejects.toThrow('noAnswer');
    await expect(oldVms.look('vmware', 'a b')).rejects.toThrow('address');
    for (const user of ['-oProxyCommand=x', '', 'a\nb'])
      await expect(oldVms.read('vmware', at, proof, user, PASSWORD)).rejects.toThrow('input');
    expect(log.join()).not.toContain('only&for');
    const given = { platform: 'vmware', address: 'vc.example', user: 'reader', password: PASSWORD };
    expect(JSON.stringify(deedOf(asked({ oldVms }), '/api/old-vms/read', given))).toBe('{"event":"oldVmsRead","about":"vc.example"}'); // prettier-ignore
  });

  it('is for administrators, over the API', async () => {
    const ask = async (path: string, body: object) =>
      JSON.parse(String((await api(asked({ oldVms }), path, new URLSearchParams(), JSON.stringify(body)))!.body)) as Record<string, string>; // prettier-ignore
    const { proof } = await ask('/api/old-vms/look', { platform: 'vmware', address: at });
    const r = await ask('/api/old-vms/read', { platform: 'vmware', address: at, proof, user: 'reader', password: PASSWORD }); // prettier-ignore
    expect(r.csv).toContain('web1');
    expect(mayAsk('member', false, '/api/old-vms/read')).toBe(false);
  });
});

describe('XML of the answers', () => {
  it('is read as far as it is needed, and takes no entities of its own', () => {
    const x = parseXml('<!DOCTYPE a [<!ENTITY x "y">]><a:b c=\'1&amp;2\'><d/><![CDATA[<raw>]]>&#228;&x;</a:b>'); // prettier-ignore
    const b = x.children.find((c) => c.name === 'b')!;
    expect(b).toMatchObject({ attrs: { c: '1&2' }, text: '<raw>ä&x;' });
    expect(b.children.map((c) => c.name)).toEqual(['d']);
  });
});
