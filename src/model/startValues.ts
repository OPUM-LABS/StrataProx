// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { z } from 'zod';
import { namePattern, withPattern } from './naming.ts';
import { DEFAULT_TYPE_NAMES, MAX_START_NUMBER, NamingSchema, NetworkSchema, type DeviceType, type ProjectConfig } from './schema.ts'; // prettier-ignore

/**
 * What a new project begins with where a company or one of its customers has a convention of its
 * own: names, domain, time servers. Only a start: every field of the project stays free. It is
 * kept by the service beside the customers, not in the projects. Pure.
 */

const naming = NamingSchema.shape;
const { domain, timeServers } = NetworkSchema.shape.addressing.shape;
const TYPES = Object.keys(DEFAULT_TYPE_NAMES) as [DeviceType, ...DeviceType[]];

/** Missing = nobody said: that of the company counts for a customer, else that of StrataProx. */
export const StartValuesSchema = z.strictObject({
  pattern: naming.pattern.refine((p) => p !== '').optional(),
  start: z.int().min(0).max(MAX_START_NUMBER).optional(),
  domain: domain.optional(),
  /** '' = the devices have no names by themselves. */
  devicePattern: naming.devicePattern,
  types: z.partialRecord(z.enum(TYPES), naming.types.shape.pve).optional(),
  timeServers: timeServers.unwrap().min(1).optional(),
});
export type StartValues = z.infer<typeof StartValuesSchema>;

export const hasStart = (v: StartValues): boolean => Object.keys(v).length > 0;

/** Without what says nothing, so that two of the same say the same. */
export function tidyStart({ types, ...rest }: StartValues): StartValues {
  const said = Object.entries(rest).filter(([, v]) => v !== undefined);
  return {
    ...(Object.fromEntries(said) as StartValues),
    ...(types && Object.keys(types).length > 0 ? { types } : {}),
  };
}

/** What counts for a customer: their own, and for the rest that of the company. */
export function startFor(company: StartValues = {}, own: StartValues = {}): StartValues {
  return tidyStart({ ...company, ...own, types: { ...company.types, ...own.types } });
}

/** The short names of the kinds that get one: where devices have none, theirs are nobody's business. */
function typesInUse({ pattern, devicePattern, types }: StartValues): StartValues['types'] {
  const forDevices = devicePattern === undefined || devicePattern.includes('{type}');
  if (forDevices || !types) return types;
  return pattern?.includes('{type}') && types.pve ? { pve: types.pve } : {};
}

/** The design with these values; what they do not name stays. */
export function withStartValues(config: ProjectConfig, v: StartValues): ProjectConfig {
  const network =
    v.pattern && v.pattern !== namePattern(config)
      ? { ...config.network, ...withPattern(config.network, v.pattern) }
      : config.network;
  return {
    ...config,
    network: {
      ...network,
      addressing: {
        ...network.addressing,
        ...(v.domain !== undefined && { domain: v.domain }),
        ...(v.timeServers && { timeServers: [...v.timeServers] }),
      },
      naming: {
        ...network.naming,
        ...(v.start !== undefined && { start: v.start }),
        ...(v.devicePattern !== undefined && { devicePattern: v.devicePattern }),
        types: { ...network.naming.types, ...typesInUse(v) },
      },
    },
  };
}

/** `to` with everything such values can set as `from` has it. */
export function sameStart(from: ProjectConfig, to: ProjectConfig): ProjectConfig {
  const { naming: n, addressing: a } = from.network;
  const rest = { ...to.network.naming };
  delete rest.devicePattern;
  const addressing = { ...to.network.addressing, nodeNamePrefix: a.nodeNamePrefix, domain: a.domain }; // prettier-ignore
  delete addressing.timeServers;
  if (a.timeServers) addressing.timeServers = a.timeServers;
  return {
    ...to,
    network: {
      ...to.network,
      addressing,
      naming: {
        ...{ ...rest, pattern: n.pattern, start: n.start, types: n.types },
        ...(n.devicePattern !== undefined && { devicePattern: n.devicePattern }),
      },
    },
  };
}
