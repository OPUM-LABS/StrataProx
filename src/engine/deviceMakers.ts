// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * Makers of what stands around a cluster: where they publish their advisories, and how the list of
 * CISA and a switch itself call them. Each address was looked up in December 2026. Pure.
 */

export interface DeviceMaker {
  id: string;
  name: string;
  /** Its advisories; missing = it has no page for them. */
  url?: string;
  /** As CISA calls it. */
  attacked: RegExp;
  /** Products of the same maker that are no devices. */
  not?: RegExp;
  /** In what a device says about itself, or the vendor in the firmware of a server. */
  says: RegExp;
}

/** Controllers of several makers of servers run its software. */
const MEGARAC = /^AMI$/i;
const make = (id: string, name: string, url: string | undefined, attacked: RegExp, says: RegExp, not?: RegExp): DeviceMaker => ({ id, name, ...(url ? { url } : {}), attacked, says, ...(not ? { not } : {}) }); // prettier-ignore

export const DEVICE_MAKERS: readonly DeviceMaker[] = [
  make('arista', 'Arista', 'https://www.arista.com/en/support/advisories-notices/security-advisories', /^Arista/i, /\bArista\b/i), // prettier-ignore
  make('asrock', 'ASRock Rack', 'https://www.asrockrack.com/support/', MEGARAC, /\bASRock/i),
  make('asus', 'ASUS', 'https://www.asus.com/security-advisory/', /^(?:ASUS|AMI)$/i, /\bASUS/i, /Live Update/i), // prettier-ignore
  make('brocade', 'Brocade', 'https://support.broadcom.com/web/ecx/security-advisory', /^(?:Brocade|Broadcom)/i, /\bBrocade\b|Fabric OS/i, /VMware|vCenter|Aria|Symantec/i), // prettier-ignore
  make('checkpoint', 'Check Point', 'https://support.checkpoint.com/security-advisories', /^Check Point/i, /Check ?Point|\bGaia\b/i, /SmartConsole/i), // prettier-ignore
  make('cisco', 'Cisco', 'https://sec.cloudapps.cisco.com/security/center/publicationListing.x', /^Cisco/i, /\bCisco\b|NX-OS/i, /Webex|AnyConnect|Secure Client|Duo/i), // prettier-ignore
  make('cyberpower', 'CyberPower', undefined, /^CyberPower/i, /Cyber ?Power/i),
  make('dlink', 'D-Link', 'https://supportannouncement.us.dlink.com/', /^D-?Link/i, /\bD-?Link\b|\bD[GX]S-\d/i), // prettier-ignore
  make('dell', 'Dell', 'https://www.dell.com/support/security', /^Dell/i, /\bDell\b/i, /RecoverPoint|dbutil/i), // prettier-ignore
  make('draytek', 'DrayTek', 'https://www.draytek.co.uk/support/security-advisories', /^DrayTek/i, /DrayTek|\bVigor/i), // prettier-ignore
  make('eaton', 'Eaton', 'https://www.eaton.com/us/en-us/company/news-insights/cybersecurity/security-notifications.html', /^Eaton/i, /\bEaton\b/i), // prettier-ignore
  make('fortinet', 'Fortinet', 'https://www.fortiguard.com/psirt', /^Fortinet/i, /Forti(?:net|Gate|Switch|OS|AP)/i, /FortiClient/i), // prettier-ignore
  make('gigabyte', 'Gigabyte', 'https://www.gigabyte.com/Support/Security', /^(?:GIGABYTE|AMI)$/i, /\bGIGABYTE\b|Giga Computing/i), // prettier-ignore
  make('hpe', 'HPE and Aruba', 'https://support.hpe.com/connect/s/securitybulletinlibrary', /^(?:Hewlett|HPE|Aruba)/i, /\bHPE?\b|Hewlett|Aruba|ProCurve|\bAOS-CX\b/i, /OneView|OpenView|Manager/i), // prettier-ignore
  make(
    'huawei',
    'Huawei',
    'https://www.huawei.com/en/psirt/all-bulletins',
    /^Huawei/i,
    /\bHuawei\b/i,
  ),
  make('ipfire', 'IPFire', 'https://www.ipfire.org/blog', /^IPFire/i, /IPFire/i),
  make('juniper', 'Juniper', 'https://advisory.juniper.net', /^Juniper/i, /\bJuniper\b|JUNOS/i),
  make('lenovo', 'Lenovo', 'https://www.lenovo.com/product_security/advisories', /^Lenovo/i, /\bLenovo\b/i), // prettier-ignore
  make(
    'mikrotik',
    'MikroTik',
    'https://mikrotik.com/supportsec',
    /^MikroTik/i,
    /MikroTik|RouterOS/i,
  ),
  make('netapp', 'NetApp', 'https://security.netapp.com/advisory/', /^NetApp/i, /\bNetApp\b/i),
  make('netgear', 'NETGEAR', 'https://www.netgear.com/about/security/', /^NETGEAR/i, /NETGEAR|\bProSafe\b/i), // prettier-ignore
  make('opnsense', 'OPNsense', 'https://forum.opnsense.org/index.php?board=11.0', /^(?:OPNsense|Deciso)/i, /OPNsense/i), // prettier-ignore
  make('paloalto', 'Palo Alto Networks', 'https://security.paloaltonetworks.com/', /^Palo Alto/i, /Palo Alto|PAN-OS/i, /Expedition/i), // prettier-ignore
  make('pfsense', 'pfSense (Netgate)', 'https://docs.netgate.com/advisories/index.html', /^(?:Netgate|pfSense)/i, /pfSense|Netgate/i), // prettier-ignore
  make('pure', 'Pure Storage', 'https://support.purestorage.com/category/m_pure_storage_product_security', /^Pure Storage/i, /Pure Storage/i), // prettier-ignore
  make('qnap', 'QNAP (switches)', 'https://www.qnap.com/en/security-advisories', /^QNAP/i, /\bQNAP\b|\bQSW-/i, /Photo Station|NAS|QTS|Helpdesk|VioStor/i), // prettier-ignore
  make(
    'ruckus',
    'RUCKUS',
    'https://support.ruckuswireless.com/security_bulletins',
    /^Ruckus/i,
    /Ruckus/i,
  ),
  make('schneider', 'APC (Schneider Electric)', 'https://www.se.com/ww/en/work/support/cybersecurity/security-notifications.jsp', /^(?:Schneider|APC)/i, /\bAPC\b|American Power|Schneider/i, /U\.motion/i), // prettier-ignore
  make('sonicwall', 'SonicWall', 'https://psirt.global.sonicwall.com/vuln-list', /^SonicWall/i, /SonicWall/i, /Email Security/i), // prettier-ignore
  make(
    'sophos',
    'Sophos',
    'https://www.sophos.com/en-us/security-advisories',
    /^Sophos/i,
    /\bSophos\b/i,
  ),
  make('supermicro', 'Supermicro', 'https://www.supermicro.com/en/support/security_center', /^Super ?micro/i, /Super ?micro/i), // prettier-ignore
  make('teltonika', 'Teltonika', 'https://www.teltonika-networks.com/support/security-centre', /^Teltonika/i, /Teltonika/i), // prettier-ignore
  make('tplink', 'TP-Link and Omada', 'https://www.tp-link.com/en/product-security/', /^TP-?Link/i, /TP-?Link|Omada|JetStream/i), // prettier-ignore
  make('ubiquiti', 'Ubiquiti (UniFi)', 'https://community.ui.com/releases/security-advisory', /^Ubiquiti/i, /Ubiquiti|UniFi|\bUS[WM]?-|EdgeSwitch/i), // prettier-ignore
  make('vertiv', 'Vertiv', 'https://www.vertiv.com/en-us/support/security-support-center/', /^Vertiv/i, /Vertiv|Liebert/i), // prettier-ignore
  make(
    'watchguard',
    'WatchGuard',
    'https://psirt.watchguard.com/',
    /^WatchGuard/i,
    /WatchGuard|Firebox/i,
  ),
  make('zyxel', 'Zyxel', 'https://www.zyxel.com/global/en/support/security-advisories', /^Zyxel/i, /\bZyxel\b/i, /NAS|Network-Attached/i), // prettier-ignore
];

export const deviceMaker = (id: string): DeviceMaker | undefined =>
  DEVICE_MAKERS.find((m) => m.id === id);
/** From what a device or a firmware says about itself. */
export const makerSaying = (text: string): DeviceMaker | undefined =>
  DEVICE_MAKERS.find((m) => m.says.test(text));

/**
 * The version in what a switch says about itself: “MikroTik RouterOS 7.16.2 (stable) CRS326”,
 * “Cisco IOS Software, …, Version 15.2(7)E3, RELEASE …”, “USW-Pro-24, 7.1.26.15869, Linux 3.6.5”.
 */
export function versionSaid(text: string): string {
  const named = /\b(?:version|ver\.?|revision|JUNOS|RouterOS|PAN-OS|FortiOS|OPNsense|firmware|Software)[:\s]+v?((?:[A-Z]{2}\.)?\d[\w.()-]*[\w)])/i.exec(text)?.[1]; // prettier-ignore
  // The version of Linux below it is not that of the device.
  const plain = /(?<![\w.-])v?((?:[A-Z]{2}\.)?\d+\.\d+(?:\.[\w-]+)+)(?![\w.])/i.exec(text.replace(/\bLinux \S+/gi, ''))?.[1]; // prettier-ignore
  return (named ?? plain ?? '').slice(0, 60);
}
