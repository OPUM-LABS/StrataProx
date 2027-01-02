// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { request } from 'node:https';
import { isIP } from 'node:net';
import { connect, type TLSSocket } from 'node:tls';
import { csvFile } from '../src/lib/csv.ts';

/**
 * Asks a vCenter or an ESXi host for its VMs, over the web services both have had since long
 * (SOAP, `/sdk`), with nothing but what Node has. It signs in, reads and signs out: no call here
 * changes anything there. The answer is the same table that the command for PowerCLI writes, so
 * the page reads both in one way.
 */

export class VsphereError extends Error {
  readonly kind: 'noAnswer' | 'otherHostKey' | 'password' | 'noVsphere';
  constructor(kind: VsphereError['kind']) {
    super(kind);
    this.kind = kind;
  }
}

export interface VsphereAt {
  host: string;
  port: number;
}
const ANSWER_MS = 60_000;
const MAX_ANSWER = 64 * 1024 * 1024;

// ------------------------------------------------------------------- the connection

/**
 * ESXi mostly has a certificate it made itself, so nobody vouches for it. Its fingerprint is shown
 * once and confirmed; from then on only that certificate is talked to. The password is sent only
 * after that.
 */
function open({ host, port }: VsphereAt, pinned: string | null): Promise<TLSSocket> {
  return new Promise((resolve, reject) => {
    const socket = connect({
      ...{ host, port, minVersion: 'TLSv1.2', rejectUnauthorized: false },
      ...(isIP(host) ? {} : { servername: host }),
    });
    const failed = () => reject(new VsphereError('noAnswer'));
    socket.setTimeout(ANSWER_MS, () => socket.destroy(new Error('timeout')));
    socket.once('error', failed);
    socket.once('secureConnect', () => {
      socket.off('error', failed);
      socket.on('error', () => undefined);
      if (pinned !== null && socket.getPeerCertificate().fingerprint256 !== pinned) {
        socket.destroy();
        return reject(new VsphereError('otherHostKey'));
      }
      resolve(socket);
    });
  });
}

/** The certificate it shows now, and whether somebody known vouches for it. */
export async function lookAt(at: VsphereAt): Promise<{ fingerprint: string; trusted: boolean }> {
  const socket = await open(at, null);
  const fingerprint = socket.getPeerCertificate().fingerprint256;
  const trusted = socket.authorized;
  socket.destroy();
  return { fingerprint, trusted };
}

// ------------------------------------------------------------------- XML, as much as is needed

export interface Xml {
  /** Without its prefix. */
  name: string;
  attrs: Record<string, string>;
  children: Xml[];
  text: string;
}
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s: string) =>
  s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(\w+));/gi, (all, dec, hex, name: string) => {
    if (name) return NAMED[name] ?? all;
    const code = dec ? Number(dec) : parseInt(hex as string, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });

/** No document type and no entities of its own: such an answer is none of ours. */
export function parseXml(text: string): Xml {
  const root: Xml = { name: '', attrs: {}, children: [], text: '' };
  const open = [root];
  const token = /<!\[CDATA\[([\s\S]*?)\]\]>|<[?!][^>]*>|<\/([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g; // prettier-ignore
  for (const [, cdata, close, tag, attrs, alone, chars] of text.matchAll(token)) {
    const top = open.at(-1)!;
    if (cdata !== undefined) top.text += cdata;
    else if (chars !== undefined) top.text += plain(chars);
    else if (close) {
      if (open.length > 1) open.pop();
    } else if (tag) {
      const one: Xml = { name: tag.replace(/^.*:/, ''), attrs: {}, children: [], text: '' };
      for (const [, name, a, b] of (attrs ?? '').matchAll(
        /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g,
      ))
        // prettier-ignore
        one.attrs[name!] = plain(a ?? b ?? '');
      top.children.push(one);
      if (!alone) open.push(one);
    }
  }
  return root;
}
const child = (x: Xml | undefined, name: string) => x?.children.find((c) => c.name === name);
const inner = (x: Xml | undefined, name: string) => child(x, name)?.text.trim() ?? '';
function all(x: Xml, name: string): Xml[] {
  return x.children.flatMap((c) => [...(c.name === name ? [c] : []), ...all(c, name)]);
}
const escaped = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// ------------------------------------------------------------------- the calls

type Ref = { type: string; id: string };
const ref = (tag: string, r: Ref) => `<${tag} type="${escaped(r.type)}">${escaped(r.id)}</${tag}>`;
const refIn = (x: Xml | undefined, name: string): Ref => {
  const at = child(x, name);
  if (!at) throw new VsphereError('noVsphere');
  return { type: at.attrs.type ?? '', id: at.text.trim() };
};

class Session {
  private readonly at: VsphereAt;
  private readonly pinned: string;
  private cookie = '';
  constructor(at: VsphereAt, pinned: string) {
    this.at = at;
    this.pinned = pinned;
  }

  /** Its answer: the `…Response`. */
  async call(name: string, inside: string): Promise<Xml> {
    const body = Buffer.from(
      `<?xml version="1.0" encoding="UTF-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><soapenv:Body><${name} xmlns="urn:vim25">${inside}</${name}></soapenv:Body></soapenv:Envelope>`,
      'utf8',
    );
    const socket = await open(this.at, this.pinned);
    const { host, port } = this.at;
    const answer = await new Promise<string>((resolve, reject) => {
      const failed = () => reject(new VsphereError('noAnswer'));
      const req = request(
        {
          ...{ method: 'POST', path: '/sdk', createConnection: () => socket, timeout: ANSWER_MS },
          headers: {
            Host: port === 443 ? host : `${host}:${port}`,
            'Content-Type': 'text/xml; charset=utf-8',
            'Content-Length': body.length,
            SOAPAction: '"urn:vim25/6.5"',
            'User-Agent': 'StrataProx',
            Connection: 'close',
            ...(this.cookie && { Cookie: this.cookie }),
          },
        },
        (res) => {
          const set = res.headers['set-cookie']?.find((c) => c.startsWith('vmware_soap_session='));
          if (set) this.cookie = set.split(';')[0]!;
          const chunks: Buffer[] = [];
          let size = 0;
          res.on('data', (c: Buffer) => {
            size += c.length;
            if (size > MAX_ANSWER) req.destroy(new Error('too large'));
            else chunks.push(c);
          });
          res.on('error', failed);
          res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        },
      );
      req.on('timeout', () => req.destroy(new Error('timeout')));
      req.on('error', failed);
      req.end(body);
    });
    const inBody = child(child(parseXml(answer), 'Envelope'), 'Body');
    const fault = child(inBody, 'Fault');
    if (fault) {
      const why = `${all(fault, 'detail').flatMap((d) => d.children.map((c) => c.name)).join(' ')} ${inner(fault, 'faultstring')}`; // prettier-ignore
      throw new VsphereError(/InvalidLogin|NoPermission|NotAuthenticated/i.test(why) ? 'password' : 'noVsphere'); // prettier-ignore
    }
    const said = child(inBody, `${name}Response`);
    if (!said) throw new VsphereError('noVsphere');
    return said;
  }
}

/** Every object of a kind with these properties, a page at a time. */
async function objects(s: Session, content: Xml, type: string, paths: readonly string[]) {
  const view = refIn(
    await s.call(
      'CreateContainerView',
      `${ref('_this', refIn(content, 'viewManager'))}${ref('container', refIn(content, 'rootFolder'))}<type>${type}</type><recursive>true</recursive>`,
    ),
    'returnval',
  );
  const collector = ref('_this', refIn(content, 'propertyCollector'));
  const out: { id: string; props: Map<string, Xml> }[] = [];
  let page = child(
    await s.call(
      'RetrievePropertiesEx',
      `${collector}<specSet><propSet><type>${type}</type><all>false</all>${paths.map((p) => `<pathSet>${p}</pathSet>`).join('')}</propSet><objectSet>${ref('obj', view)}<skip>true</skip><selectSet xsi:type="TraversalSpec"><name>view</name><type>ContainerView</type><path>view</path><skip>false</skip></selectSet></objectSet></specSet><options><maxObjects>100</maxObjects></options>`,
    ),
    'returnval',
  );
  // More pages than there can be VMs would be an answer without an end.
  for (let i = 0; page && i < 500; i++) {
    for (const o of page.children.filter((c) => c.name === 'objects'))
      out.push({
        id: inner(o, 'obj'),
        props: new Map(
          o.children
            .filter((c) => c.name === 'propSet')
            .flatMap((p) => {
              const val = child(p, 'val');
              return val ? [[inner(p, 'name'), val] as const] : [];
            }),
        ),
      });
    const token = inner(page, 'token');
    if (!token) break;
    page = child(
      await s.call('ContinueRetrievePropertiesEx', `${collector}<token>${escaped(token)}</token>`),
      'returnval',
    );
  }
  return out;
}

const PATHS = ['name', 'config.template', 'config.guestFullName', 'config.firmware', 'config.hardware.numCPU', 'config.hardware.memoryMB', 'config.hardware.device', 'guest.guestFullName', 'guest.ipAddress', 'snapshot'] as const; // prettier-ignore

/** The table of its VMs. Templates and the small helpers vCenter runs for itself are none. */
export async function vmsOf(
  at: VsphereAt,
  pinned: string,
  user: string,
  password: string,
): Promise<string> {
  const s = new Session(at, pinned);
  const content = child(
    await s.call('RetrieveServiceContent', '<_this type="ServiceInstance">ServiceInstance</_this>'),
    'returnval',
  );
  const sessions = ref('_this', refIn(content, 'sessionManager'));
  await s.call('Login', `${sessions}<userName>${escaped(user)}</userName><password>${escaped(password)}</password>`); // prettier-ignore
  try {
    const networks = new Map(
      (await objects(s, content!, 'Network', ['name'])).map((n) => [n.id, n.props.get('name')?.text ?? '']), // prettier-ignore
    );
    const rows = (await objects(s, content!, 'VirtualMachine', PATHS)).flatMap(({ props }) => {
      const text = (p: (typeof PATHS)[number]) => props.get(p)?.text.trim() ?? '';
      const name = text('name');
      if (!name || text('config.template') === 'true' || /^vCLS[- ]/.test(name)) return [];
      const devices = props.get('config.hardware.device')?.children ?? [];
      const kind = (d: Xml) => (d.attrs['xsi:type'] ?? '').replace(/^.*:/, '');
      const disks = devices
        .filter((d) => kind(d) === 'VirtualDisk')
        .map((d) => Math.ceil(Number(inner(d, 'capacityInKB')) / 1024 / 1024));
      const card = devices.find((d) => child(d, 'macAddress'));
      const backing = child(card, 'backing');
      const net = inner(backing, 'deviceName') || networks.get(inner(child(backing, 'port'), 'portgroupKey')) || ''; // prettier-ignore
      const snapshots = props.get('snapshot');
      return [
        [
          ...[name, text('guest.guestFullName') || text('config.guestFullName')],
          ...[text('config.firmware'), text('config.hardware.numCPU')],
          Math.round((Number(text('config.hardware.memoryMB')) / 1024) * 10) / 10,
          ...[disks.join(' '), net, text('guest.ipAddress'), inner(card, 'macAddress')],
          // Set by hand there: something may hang on it.
          inner(card, 'addressType').toLowerCase() === 'manual' ? 'True' : 'False',
          devices.some((d) => kind(d) === 'VirtualTPM') ? 'True' : 'False',
          devices.some((d) => /^VirtualUSB(RemoteHost|RemoteClient)?$/.test(kind(d))) ? 'True' : 'False', // prettier-ignore
          snapshots ? all(snapshots, 'rootSnapshotList').length + all(snapshots, 'childSnapshotList').length : 0, // prettier-ignore
        ],
      ];
    });
    return csvFile(
      ['Name', 'OS', 'Firmware', 'NumCpu', 'MemoryGB', 'Disks', 'Network', 'IP', 'MAC', 'FixedMAC', 'TPM', 'USB', 'Snapshots'], // prettier-ignore
      rows,
    );
  } finally {
    await s.call('Logout', sessions).catch(() => undefined);
  }
}
