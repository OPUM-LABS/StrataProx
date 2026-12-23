export const APP_NAME = 'StrataProx';
/** Credit in the footer and the exported plans (v1.11 item 1). */
export const APP_AUTHOR = 'Michel Perrin';
export const APP_ORG = '@OPUM-Labs';
export const APP_ORG_URL = 'https://github.com/OPUM-LABS';
/** The public website: the same app, without a service behind it. */
export const APP_SITE = { origin: 'https://opum-labs.github.io', pathname: '/StrataProx/' };
/** How the installer gets addresses from StrataProx in Docker. */
export const DOCKER_GUIDE =
  'https://github.com/OPUM-LABS/StrataProx/blob/main/service/DOCKER.md#dhcp-for-the-installer';
export const APP_TAGLINE = 'Proxmox VE Infrastructure Planner & Deployment Assistant';

/** Storage key prefix for everything StrataProx keeps in localStorage. */
export const STORAGE_PREFIX = 'strataprox';

/** Mark (a `<meta>` name) the self-hosted service puts in the page it hands out (v2.0). */
export const SERVICE_MARK = 'strataprox-service';
