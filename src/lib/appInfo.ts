// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

export const APP_NAME = 'StrataProx';
/** Credit in the footer and the exported plans (v1.11 item 1). */
export const APP_AUTHOR = 'Michel Perrin';
/** The brand StrataProx is made under; the documents name only it, and no person. */
export const APP_ORG = 'OPUM-Labs';
export const APP_ORG_URL = 'https://github.com/OPUM-LABS';
/** The year its copyright notice names. */
export const APP_SINCE = 2026;
/** The source of this very program: a changed version leads to its own (AGPL, section 13). */
export const SOURCE_URL = 'https://github.com/OPUM-LABS/StrataProx';
/** The licence, and what is added to it. */
export const LICENCE_URL = `${SOURCE_URL}/blob/main/NOTICE.md`;
/** A thank you, for those who want to. Only a link: their button would be an outside request. */
export const COFFEE_URL = 'https://buymeacoffee.com/opum_labs';
/** What a licence is for, and how to get one. */
export const LICENCE_GUIDE =
  'https://github.com/OPUM-LABS/StrataProx/blob/main/service/docs/own-logo.md';
/** Where somebody on the website finds the edition with servers. */
export const SELF_HOSTED_GUIDE =
  'https://github.com/OPUM-LABS/StrataProx/blob/main/service/README.md';
/** The public website: the same app, without a service behind it. */
export const APP_SITE = { origin: 'https://opum-labs.github.io', pathname: '/StrataProx/' };
/** How the installer gets addresses from StrataProx in Docker. */
export const DOCKER_GUIDE =
  'https://github.com/OPUM-LABS/StrataProx/blob/main/service/docs/dhcp.md#with-docker';
/** StrataProx in another network than the new servers. */
export const ROUTED_GUIDE =
  'https://github.com/OPUM-LABS/StrataProx/blob/main/service/docs/customer-staging.md#2-open-the-firewall';
export const APP_TAGLINE = 'Proxmox VE Infrastructure Planner & Deployment Assistant';

/** Storage key prefix for everything StrataProx keeps in localStorage. */
export const STORAGE_PREFIX = 'strataprox';

/** Mark (a `<meta>` name) the self-hosted service puts in the page it hands out (v2.0). */
export const SERVICE_MARK = 'strataprox-service';
/** Meta element with role and name of who is signed in; missing = the first account. */
export const USER_MARK = `${SERVICE_MARK}-user`;
/** The same for how they want to see StrataProx; missing = with everything explained. */
export const VIEW_MARK = `${SERVICE_MARK}-view`;
