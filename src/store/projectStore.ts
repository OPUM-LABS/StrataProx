// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { outagesAfter } from '../engine/outages.ts';
import { haAsRead } from '../engine/haChoice.ts';
import { failedBetween } from '../engine/deadServer.ts';
import { withDiskKept } from '../engine/guestStatus.ts';
import { onTheWay, orderState } from '../lib/ordered.ts';
import { orderOfChange } from '../lib/orderOfChange.ts';
import { moveTicks } from '../engine/moves.ts';
import { undoOf } from '../engine/repairProof.ts';
import { allNodes, nodeInfo } from '../engine/networkRenderer.ts';
import { nodeCompute } from '../model/derive.ts';
import { serialsOf } from '../engine/diskSwap.ts';
import { diskRoles, swapOf } from '../engine/diskRoles.ts';
import { leftPart, leftRoundOf, withoutLeft } from '../lib/strays.ts';
import { type Place, startPlace, projectKey, asState, asFile, OLD_KEY } from './place.ts';
import { RESTORE_TEST } from '../engine/asRead.ts';
import { omit } from '../lib/omit.ts';
import { type Handover, type OpenPointNote, MAX_RECORD } from '../model/schema.ts';
import { withoutJobGuest } from '../engine/backupJobs.ts';
import { withRacksKept } from '../engine/rackPlan.ts';
import { withSocket } from '../model/sockets.ts';
import { signedInAs } from '../lib/recordedBy.ts';
import { withFreeStart, type FreeStart } from '../model/freeStart.ts';
import { withStartValues, type StartValues } from '../model/startValues.ts';
import { withUpsKept } from '../model/upsKept.ts';
import { DEFAULT_NIC_GROUP } from '../engine/ownPorts.ts';
import { oobPlan, realPorts } from '../engine/oobPlan.ts';
import { withMaintenanceKept, withNetworkMoved } from '../engine/addressesKept.ts';
import {
  withJacksFound,
  withPlacesFitting,
  withPlacesKept,
  withSwitchesDrawn,
} from '../engine/placesKept.ts';
import { withBridgeNumber, withNumber, withOwnVlan } from '../engine/plainVlans.ts';
import { vmNetworkIds, withStack } from '../engine/vmStack.ts';
import { withColorKept, withPortVlansMoved, withVlanColor } from '../model/vlanColors.ts';
import { withAddedDevice } from '../engine/ownDevices.ts';
import { removeOwnDevice, renameOwnDevice, withBmcAddress, withMaintenancePort, withOwnPort, withPortAddress, withServerAddress } from '../model/ownDevices.ts'; // prettier-ignore
import { explicitLayout, withAutoPorts, withLayout, withStorageKept } from '../engine/portPlan.ts';
import { withQdeviceRoom } from '../model/rooms.ts';
import { withLineModel } from '../model/hardware.ts';
import { FILED } from '../lib/handover.ts';
import { stable } from '../lib/mergeProjects.ts';
import { isDone, buildDeploymentPlan } from '../engine/deploymentPlan.ts';
import { planNetwork } from '../engine/networkGenerator.ts';
import { guestHomes, guestReach, type GuestReach } from '../engine/guestReach.ts';
import { isInUse, isRepairing, isSettled, isWork, linksSwitches } from '../lib/inUse.ts';
import { withPortSettings, withNodeNicName, withPortNamed } from '../model/nicNames.ts';
import { chosenPath, installChoice } from '../lib/deployGuide.ts';
import { withCovered, type CoverWay } from '../engine/coverGuests.ts';
import type { BackupServerFacts } from '../model/backupFacts.ts';
import { guestsOnBridge, withBridge } from '../engine/mainBridge.ts';
import {
  addBridge,
  changeBridge,
  guestsRenamed,
  moreBridges,
  moveBridge,
  removeBridge,
} from '../engine/moreBridges.ts';
import type { Device, GuestVlan, MoreBridge, Move, NicRound, RestoreTests, ServerNet, UpdateRound } from '../model/schema.ts'; // prettier-ignore
import { type Rename, withCardNames } from '../engine/nicRename.ts';
import type { ReadyDate } from '../engine/readiness.ts';
import { cephRelease, withCephRelease } from '../engine/cephCapacity.ts';
import { hasCeph } from '../model/extraStorage.ts';
import { withSuggestions } from '../model/suggested.ts';
import { withDeviceName } from '../model/naming.ts';
import {
  cablesWithoutRow,
  withDelivery,
  withDeviceCable,
  withExact,
  withPrice,
  withOwnPart,
  withoutOwnPart,
  withPortCables,
  withOrder,
  withServerThere,
  withThere,
} from '../model/order.ts';
import {
  noCableWithoutRow,
  placesWithoutRow,
  switchesWithoutRow,
  withCablesSeen,
  withoutCable,
} from '../model/noCable.ts';
import type {
  CableChoice,
  Currency,
  OrderConfig,
  OrderDelivery,
  OwnPart,
  RacksConfig,
  SwitchFacesConfig,
} from '../model/schema.ts';
import { withAnswer, type Answer, type QuestionId } from '../engine/confirm.ts';
import { withDeviceAddresses, type DeviceRef } from '../engine/addressPlan.ts';
import { changeLog } from '../engine/changeLog.ts';
import { toOrder, heldBy } from '../engine/billOfMaterials.ts';
import { nextTaskId, withAdjustment, withoutOwnTask, withOwnTask } from '../engine/tasks.ts';
import { completeTasks } from '../lib/nightly.ts';
import { newestEntries } from '../lib/routines.ts';
import { without, withLog } from '../lib/taskLog.ts';
import { withServerSettings, type ServerSettings } from '../engine/backupServerView.ts';
import { readGuests, withGuestLoad } from '../engine/guestLoad.ts';
import { countMoves } from '../engine/moves.ts';
import { approvalNow } from '../engine/approval.ts';
import { renumbered, withoutGuest } from '../engine/services.ts';
import { localDay } from '../lib/routines.ts';
import { fitOf, mainOf, shownWith, type Preparing } from '../lib/prepared.ts';
import { lastFinished, type ChangeLog, type Sent } from '../model/schema.ts';
import { knownDead } from '../engine/deadServer.ts';
import { canWait, doneSteps, pausedOf, resumed, tickedSteps } from '../lib/pausedChange.ts';
import { withOwnNetwork, withoutNetwork, withVlan, isTaken } from '../engine/networks.ts';
import { withServersIn, type OtherNetwork } from '../engine/reportedNetwork.ts';
import { keepKnown } from '../engine/measuredPower.ts';
import { withSwitchesHeard } from '../engine/switchesHeard.ts';
import {
  keptAs,
  withBareServers,
  withMachinesMoved,
  withoutMoved,
  type Placed,
} from '../engine/bareServers.ts';
import { applyServer, takeFromServer } from '../engine/serverImport.ts';
import type { Taken } from '../engine/verifyServers.ts';
import { guestsBack } from '../engine/changeGuests.ts';
import {
  addGuestVlan,
  changeGuestVlan,
  subnetAlong,
  gatewayAlong,
  guestVlanId,
  guestsInNewVlan,
  takenVlans,
  usedByGuests,
  withVlansInUse,
  removeGuestVlan,
} from '../engine/guestVlans.ts';
import {
  addServerNet,
  changeServerNet,
  isSubnetFree,
  removeServerNet,
  vlanInstead,
  withSeat,
  type Seat,
} from '../engine/serverNets.ts';
import type { Guest } from '../model/guests.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { markSeen, planAgain } from '../engine/guestStatus.ts';
import { useSyncExternalStore } from 'react';
import { useStore } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { createStore } from 'zustand/vanilla';
import { useFailure } from './failureStore.ts';
import { newProject } from './newProject.ts';
import { migrateProjectData } from '../model/migrations.ts';
import { formatIssues } from '../model/projectFile.ts';
import {
  MAX_HISTORY,
  MAX_NIC_GROUPS,
  MAX_VNETS,
  MAX_NODES,
  MAX_PREPARED,
  MAX_OWN_TASKS,
  ProjectConfigSchema,
  ProjectDataSchema,
  SCHEMA_VERSION,
  type Change,
  type NicGroup,
  type OwnTask,
  type TaskAdjustment,
  type TaskLog,
  type ProjectConfig,
  type ProjectData,
  type Repair,
  type RiskAcceptance,
  type Service,
  type TestResult,
  type TrafficRole,
  type Vlan,
  type OsdLayout,
  type Vnet,
  type PortLink,
} from '../model/schema.ts';
import {
  movedLast,
  orderBefore,
  renumberKeys,
  renumberRecord,
  renumberServers,
  withFreeServers,
  withoutGoneKeys,
  withoutGoneServers,
  withStoragesOfServers,
} from '../model/serverOrder.ts';
import { goneLast, goneServers, serverCount, withoutServers } from '../model/serverEdit.ts';

export const STORAGE_KEY = OLD_KEY;
export const BACKUP_KEY = `${STORAGE_KEY}:backup`;
/** Every part of a project, as not there. */
const NOTHING_OPEN = Object.fromEntries(
  Object.keys(ProjectDataSchema.out.shape).map((k) => [k, undefined]),
) as Partial<ProjectData>;
const MIGRATION_FAILED = '__strataproxMigrationFailed';

type Config = ProjectConfig;

/** What an edit of the design makes of the guests. */
type GuestEdit = (guests: Guest[], before: Config, after: Config) => Guest[];

export interface ProjectState extends ProjectData {
  /**
   * Set when stored data could not be restored; the app then starts from defaults.
   * Holds the technical reason (English); the UI words the message.
   */
  restoreError: string | null;
  /** With it: when the older copy that is open instead was last changed; null = an empty one. */
  restoredFrom: string | null;

  updateMeta: (
    patch: Partial<Pick<Config['meta'], 'name' | 'pveVersion' | 'mode' | 'purpose' | 'guestKey'>>,
  ) => void;
  updateCluster: (patch: Partial<Omit<Config['cluster'], 'compute'>>) => void;
  updateCompute: (patch: Partial<Config['cluster']['compute']>) => void;
  updateInstall: (patch: Partial<Config['install']>) => void;
  updateOperations: (patch: Partial<Config['operations']>) => void;
  updateSecurity: (patch: Partial<Config['security']>) => void;
  updateNotifications: (patch: Partial<Config['notifications']>) => void;
  updateMigration: (patch: Partial<Config['migration']>) => void;
  /** The VMs that move here (engine/moves.ts). */
  /** `whole`: these are all of them, as when a list was read. */
  setMoves: (fn: (moves: Move[]) => Move[], whole?: boolean) => void;
  /** VMs that belong together (engine/services.ts). */
  setServices: (fn: (services: Service[]) => Service[]) => void;
  updatePower: (patch: Partial<Config['power']>) => void;
  updateWindows: (patch: Partial<Config['windows']>) => void;
  updateMonitoring: (patch: {
    [K in keyof Config['monitoring']]?: Config['monitoring'][K] | undefined;
  }) => void;
  updateRooms: (patch: Partial<Config['rooms']>) => void;
  /** What is plugged in where; undefined = no switch is drawn. */
  /** Guests that a backup job of the servers includes from now on. */
  coverGuests: (way: CoverWay, ids: readonly number[]) => void;
  setSwitchFaces: (faces: SwitchFacesConfig | undefined) => void;
  /** Where things stand in the racks; `undefined` in it = as suggested. */
  /** An edit of model/roomEdit.ts or model/ups.ts. */
  changeRooms: (edit: (c: Config) => Config, quiet?: boolean) => void;
  updateRacks: (patch: { [K in keyof RacksConfig]?: RacksConfig[K] | undefined }) => void;
  /** What the Documentation page was set to. */
  updateReport: (patch: Partial<Config['report']>) => void;
  /** What the bridge of the guests is called. */
  setBridge: (name: string) => void;
  /** Bridges beside it (engine/moreBridges.ts). */
  /** SDN or plain bridges; the networks of the VMs go along. */
  setStack: (stack: 'sdn' | 'linux') => void;
  addBridge: () => void;
  /** Further networks of the servers, a Linux VLAN each (engine/serverNets.ts). */
  addServerNet: () => void;
  changeServerNet: (id: string, patch: Partial<Omit<ServerNet, 'id'>>) => void;
  removeServerNet: (id: string) => void;
  /** Puts a network of the servers on another bridge, bond or port, on every server. */
  moveServerNetwork: (what: TrafficRole | { net: string }, to: Seat) => void;
  /** A Linux VLAN there, instead of a bridge that was to be called like one. */
  addVlanInstead: (bridge: string, vlan: number, on: Seat) => void;
  /** Further networks of the guests on the main bridge (engine/guestVlans.ts). */
  addGuestVlan: () => void;
  changeGuestVlan: (vlan: number, patch: Partial<GuestVlan>) => void;
  removeGuestVlan: (vlan: number) => void;
  /** The VLAN the switch gives what the VMs on a further bridge send without a tag. */
  setBridgeNumber: (name: string, vlan: number | null) => void;
  changeBridge: (name: string, patch: Partial<MoreBridge>) => void;
  /** On the ports with this one in them; null = on none. */
  moveBridge: (name: string, port: string | null, node?: number) => void;
  removeBridge: (name: string) => void;
  updateNetwork: (
    patch: Partial<Omit<Config['network'], 'nicGroups' | 'switch' | 'addressing'>>,
  ) => void;
  /** Names, domain and time servers as new projects have them. */
  takeStartValues: (values: StartValues) => void;
  updateSwitch: (patch: Partial<Config['network']['switch']>) => void;
  updateAddressing: (patch: Partial<Omit<Config['network']['addressing'], 'vlans'>>) => void;
  updateVlan: (role: TrafficRole, patch: Partial<Vlan>) => void;
  /** Its traffic uses the network of `owner`; null = no second Corosync link. */
  removeNetwork: (role: TrafficRole, owner: TrafficRole | null) => void;
  /** Gives traffic a network of its own again. */
  ownNetwork: (role: TrafficRole) => void;
  /** Gives a network a VLAN no other one has. */
  separateNetwork: (role: TrafficRole) => void;
  /** Addresses of devices outside the servers (the IP plan). */
  setDeviceAddresses: (entries: readonly { ref: DeviceRef; address: string }[]) => void;
  /** One more device with an address: one of the project by its key, or something with a name. */
  addDevice: (what: { name: string; device?: string }, address: string) => void;
  renameDevice: (id: string, name: string) => void;
  removeDevice: (id: string) => void;
  /** null = it counts up from the first server again. */
  /** null = the usual one. */
  setVlanColor: (key: string, color: string | null) => void;
  setServerAddress: (node: number, ip: string | null) => void;
  setBmcAddress: (node: number, ip: string | null) => void;
  /** Whether this device has a port for remote maintenance alone. */
  setOwnPort: (id: string, has: boolean) => void;
  /** Two ports for remote maintenance give each other their addresses. */
  swapMaintenancePorts: (a: string, b: string) => void;
  /** The same for a port of another device, by its ID. */
  setMaintenancePort: (id: string, ip: string | null) => void;
  addNicGroup: (group?: NicGroup) => void;
  updateNicGroup: (index: number, patch: Partial<NicGroup>) => void;
  /** Removes NIC group `index`; port layout and per-node names of later groups move up. */
  removeNicGroup: (index: number) => void;
  /** Sets the manual port assignment; `undefined` = automatic. */
  /** `node`: where that server has ports of its own, only there. */
  setPortLayout: (layout: PortLink[] | undefined, node?: number) => void;
  /** Whether a port of a server has no cable on purpose. It says how the cluster is. */
  setNoCable: (node: number, ref: string, on: boolean) => void;
  /** What connects the networks; undefined = nobody has said. */
  setRouter: (router: Config['network']['router']) => void;
  updateSdn: (patch: Partial<Omit<Config['network']['sdn'], 'vnets'>>) => void;
  addVnet: () => void;
  updateVnet: (index: number, patch: Partial<Vnet>) => void;
  removeVnet: (index: number) => void;
  /** Sets the custom name of NIC `position` in group `group`; '' = automatic name. */
  setNicName: (group: number, position: number, name: string) => void;
  /** Sets node `node`'s own name for a NIC; '' = use the default name. */
  setNodeNicName: (node: number, group: number, position: number, name: string) => void;
  /** This port of the server is the one with that name; the one that had it gets the other. */
  namePort: (node: number, group: number, position: number, name: string) => void;
  /** Which socket at the back a port of a server is; '' = not known. */
  setSocket: (node: number, port: string, socket: string) => void;
  /** What the switches said at the ports of a server while it was looked at. */
  hearSwitches: (node: number, list: { nic: string; name: string; port: string }[]) => void;
  /** The model wanted for a line of the order list; '' = none. */
  setOrderModel: (line: string, model: string) => void;
  /** What one piece costs; null = not known. */
  setOrderPrice: (line: string, price: number | null) => void;
  setCurrency: (currency: Currency) => void;
  setVat: (vat: 'without' | 'with' | undefined) => void;
  /** Already there or not needed; `usual` = what counts without saying so. */
  setOrderThere: (line: string, there: boolean, usual: boolean) => void;
  /** An edit of model/order.ts. */
  changeOrder: (edit: (c: Config) => Config) => void;
  setServerThere: (node: number, there: boolean) => void;
  /** What is ordered by now; null = nothing. */
  setOrdered: (sent: Sent | null) => void;
  /** How many of a line have arrived, and what one of them cost in the end. */
  setArrived: (line: string, patch: { came?: number; cost?: number | undefined }) => void;
  saveOwnPart: (part: Omit<OwnPart, 'id'>, id?: string) => void;
  removeOwnPart: (id: string) => void;
  /** A server (`server-1`) or another device; '' = as the pattern says. */
  setDeviceName: (key: string, name: string) => void;
  setOrderExact: (line: string, yes: boolean) => void;
  setOrderDelivery: (patch: OrderDelivery) => void;
  setDeviceCable: (key: string, patch: NonNullable<OrderConfig['cables']>[string]) => void;
  /** The cable of these ports, in every server that shares them with server `node`. */
  /** Another edit of the switches (model/switchEdit.ts); `quiet` = nothing on the servers changes. */
  changeSwitches: (edit: (c: Config) => Config, quiet?: boolean) => void;
  /** An edit of model/storageEdit.ts. */
  changeStorages: (edit: (c: Config) => Config, quiet?: boolean | 'fact') => void;
  /** An edit of model/hardware.ts. */
  changeHardware: (edit: (c: Config) => Config) => void;
  setPortCables: (refs: readonly string[], patch: CableChoice, node?: number) => void;
  updateStorage: (patch: Partial<Omit<Config['storage'], 'ceph'>>) => void;
  updateCeph: (patch: Partial<Omit<Config['storage']['ceph'], 'nodes'>>) => void;
  /** Applies a collected server to the plan and keeps its facts as server `node`. */
  applyServer: (node: number, facts: ServerFacts) => void;
  /** Servers without Proxmox VE, with the hardware they told the installer ISO. */
  /** `installs`: the ISO that read them installs them too, where nobody has said how yet. */
  takeBareServers: (list: Placed[], installs?: boolean) => void;
  /** Plans the servers in the network they reported from, the first one at `first`. */
  planServersIn: (net: OtherNetwork, first: string) => void;
  /** Sets parts of the design to what the last read of these servers says. */
  takeFromServers: (parts: { node: number; what: Taken }[]) => void;
  /** Keeps a later read of server `node` without changing the plan (the check after setup). */
  storeServer: (node: number, facts: ServerFacts) => void;
  /** Another object with every edit that puts the servers in another order, reads and ticks too. */
  reordered?: object;
  /** These servers go out of a design that is not set up yet, with all that was set for them. */
  removeServers: (nodes: readonly number[]) => void;
  /** Forgets the collected facts of server `node` (the plan stays as it is). */
  forgetServer: (node: number) => void;
  /** Adds a guest, or puts it in the place of guest `replaces`; the list stays in ID order. */
  saveGuest: (guest: Guest, replaces?: number) => void;
  /** HA for these guests, or for none of them any more. */
  watchGuests: (ids: readonly number[], on: boolean) => void;
  removeGuest: (id: number) => void;
  /** Gives node `node` (1-based) its own OSD layout, or `null` to use the default again. */
  setCephNode: (node: number, layout: OsdLayout | null) => void;
  /** An edit of model/people.ts, or of who is told (engine/notifications.ts). */
  changeAdmin: (edit: (c: Config) => Config) => void;
  /** An edit of model/backupEdit.ts, or of storageEdit.ts for a storage with backups. */
  changeBackup: (edit: (c: Config) => Config) => void;
  updateBackup: (patch: Partial<Omit<Config['backup'], 'features'>>) => void;
  updateFeatures: (patch: Partial<Config['backup']['features']>) => void;

  acceptRisk: (ruleId: string, acceptance: Omit<RiskAcceptance, 'acceptedAt'>) => void;
  revokeRisk: (ruleId: string) => void;
  /** Says that the plan is right about something no server told (v1.30): from now on it counts. */
  /** What no server tells about a running cluster, for its documents. */
  answerQuestion: (id: QuestionId, answer: Answer) => void;
  /**
   * Takes over a solution of the health check. `change` names the change it is on a cluster that
   * runs; an open one takes it in.
   */
  solve: (config: Config, change: string | null) => void;
  /** Hides a recommendation as it is now; null shows it again. */
  hideCheck: (ruleId: string, fingerprint: string | null) => void;
  /** Says that a part of the design is right as a new project starts with it. */
  confirmDesign: (id: string) => void;

  setChecklistStep: (stepId: string, done: boolean) => void;
  /** Ticks steps a read shows as done. */
  tickSteps: (stepIds: string[]) => void;
  /** The servers say that these are not done: the ticks go, as if nobody had set them. */
  untickSteps: (stepIds: string[]) => void;
  /** The server was installed anew: its facts and the ticks of its steps are of before. */
  forgetSetup: (node: number) => void;
  /**
   * Whether the reads of these servers are of before they are installed anew. Outdated, the ticks
   * of `stepKeys` go too: they were of the old installation.
   */
  setOutdated: (nodes: number[], outdated: boolean, stepKeys?: string[]) => void;
  /** The documents were filed again after a change. */
  fileAgain: () => void;
  /** Not while a change of a cluster in use is open. */
  resetChecklist: () => void;
  /** Keeps what came out of a test of the Verify stage; passed, its step is ticked. */
  recordTest: (
    stepId: string,
    result: TestResult['result'],
    note: string,
    by?: { at?: string; who?: string },
  ) => void;
  /** The day (YYYY-MM-DD) a routine was last done, which also ticks it; null forgets both. */
  recordRoutine: (
    stepId: string,
    day: string | null,
    entry?: Partial<Pick<TaskLog, 'title' | 'who' | 'result' | 'note'>>,
  ) => void;
  /** The day the handover record was signed; null = it is not. */
  setRecordSigned: (day: string | null, record?: string) => void;
  /** The record as it was downloaded: what will be signed. After the signature it stays. */
  keepRecord: (record: string) => void;
  /** Who sees to an open point of the handover; null forgets it. */
  setOpenPoint: (key: string, note: Partial<OpenPointNote> | null) => void;
  /** Whoever has checked the plan stands for it; null takes that back. */
  approvePlan: (who: { name: string; company: string } | null) => void;
  /** Confirms something for the case of a loss, or takes it back with null. */
  setReady: (what: ReadyDate, at: string | null) => void;
  /** After a read of the servers: completes the tasks that are due and that it proves. */
  completeByRead: () => void;
  /** Takes an entry out of the log; the task counts from the one before it. */
  deleteLogEntry: (index: number) => void;
  /** Takes somebody out of the log: what was done stays, without the name. */
  forgetName: (who: string) => void;
  /** Changes a predefined task; null puts it back to how it comes. */
  adjustTask: (id: string, patch: TaskAdjustment | null) => void;
  /** Adds an own task (without `id`) or changes one. */
  saveTask: (task: Omit<OwnTask, 'id'> & { id?: string }) => void;
  deleteTask: (id: string) => void;
  /** Takes the result back: the test is still to do. */
  clearTest: (stepId: string) => void;

  /** Starts a change: the project as it is becomes `change.before`, the project the target. */
  /** Starts a change; with `repair`, the replacement of what failed. */
  /** `fromEdits`: the change is what was edited in the design without one. */
  /** An edit of a cluster that is set up, until somebody has said what it is. */
  held?: { edit: (config: Config) => Config; guests?: GuestEdit } | undefined;
  /**
   * `change`: it starts one of this name. `runs`: the cluster is like that already. `join`: it goes
   * into the open repair.
   */
  answerHeld: (what: 'change' | 'runs' | 'leave' | 'join', name?: string) => void;
  startChange: (
    name: string,
    options?: {
      repair?: Repair | undefined;
      fromEdits?: boolean;
      then?: Change['then'];
      named?: 'edits';
    },
  ) => void;
  /** Replaces what failed. A change that is open waits meanwhile, and goes on by itself after it. */
  startRepair: (name: string, repair: Repair) => void;
  /** Starts the change that takes server `node` out of the cluster. */
  startRemoval: (name: string, node: number) => void;
  /** The edits of the design are how the cluster runs already: no change comes of them. */
  acceptEdits: () => void;
  /** Puts the design back as it was before them. */
  undoEdits: () => void;
  /** Minutes until the network safety net puts the old file back (1–60). */
  setSafetyMinutes: (minutes: number) => void;
  /** Drops the change and puts the project back as it was before it, with its guests. */
  /** `way`: what takes the ticked steps back, and which settings they were about. */
  cancelChange: (steps?: string[], way?: { undo: string[]; about: string[] }) => void;
  /** No reminder of the open change until that day; '' = it does not wait. */
  setWait: (until: string, what: string) => void;
  /** Set while the page shows a prepared change instead of the project itself. */
  preparing?: Preparing | undefined;
  /** Prepares a further change and shows it; null = edits have to be explained first, or too many. */
  prepareChange: (name: string, by?: string) => string | null;
  /** Shows one; false = it does not go with the design any more without an answer. */
  openPrepared: (id: string) => boolean;
  /** Back to the project itself; what was prepared is kept. */
  leavePrepared: () => void;
  /** The answers where both it and the project changed the same: its design from now on. */
  settlePrepared: (id: string, config: Config) => void;
  /** Another name for the open change. */
  /** `follows`: it is made from the edits, as before; else somebody has typed it. */
  nameChange: (name: string, follows?: boolean) => void;
  namePrepared: (id: string, name: string) => void;
  removePrepared: (id: string) => void;
  /** Makes it the open change; false = another one runs, or it needs an answer. */
  startPrepared: (id: string) => boolean;
  /**
   * Ends the change: the target stays the project. Returns the project as it was before
   * (to keep as a variant), or null when no change is open.
   */
  /** `undone`: the titles of steps nobody ticked. */
  /** `unseen`: those somebody ticked and no read has shown. */
  finishChange: (beforeName: string, open?: number, facts?: string[], undone?: string[], unseen?: string[]) => ProjectData | null; // prettier-ignore
  /** What the user writes about a finished change, by its place in the history. */
  setHistoryNote: (index: number, note: string) => void;

  /** Replaces the whole project (used by JSON import). Input must already be validated. */
  loadProject: (project: ProjectData) => void;
  /** The read server whose reads this project follows (v2.0 item 4); null = none. */
  setFollows: (server: string | null) => void;
  /** The connection of the backup server, and what it last said. */
  setFollowsBackup: (server: string | null) => void;
  setDevices: (devices: Device[]) => void;
  storeBackupServer: (facts: BackupServerFacts) => void;
  /** The design gets what the backup server has set: it runs like that, so it is no change. */
  takeServerSettings: (settings: ServerSettings) => void;
  /** The open round of updates; undefined ends it. */
  setUpdateRound: (round: UpdateRound | undefined) => void;
  /** Ends the round where it is; guests that are still elsewhere are remembered. */
  giveUpRound: () => void;
  /** Goes on with the server whose guests are still elsewhere. */
  resumeLeft: (node: number) => void;
  /** They stay where they are. */
  forgetLeft: (node: number) => void;
  setNicRound: (round: NicRound | undefined) => void;
  /** The cards of a server have new names now: the design follows, which is no edit of it. */
  cardsRenamed: (node: number, renames: readonly Rename[]) => void;
  setRestoreTests: (tests: RestoreTests | undefined) => void;
  /** The deployment from the app has ended; undefined = one begins again. */
  setDeployed: (deployed: ProjectData['deployed']) => void;
  /** What the scripts ran with, by hand. */
  setRanWith: (ranWith: ProjectData['ranWith']) => void;
  /**
   * `start`: what new projects of this customer begin with; `keep`: its name, and values no other
   * cluster of the customer has. Both say which project it is, so they are not reset.
   */
  resetProject: (start?: StartValues, keep?: { name: string; free: FreeStart | null }) => void;
  dismissRestoreError: () => void;
}

/** Ceph keeps its release through a change, also where Proxmox VE goes to the next version. */
function cephStays(config: Config): Config {
  if (!hasCeph(config)) return config;
  const ceph = { ...config.storage.ceph, release: cephRelease(config) };
  return { ...config, storage: { ...config.storage, ceph } };
}

function sameCeph(config: Config, before: Config): Config {
  const { release } = before.storage.ceph;
  if (!release || !hasCeph(config)) return config;
  return {
    ...config,
    storage: { ...config.storage, ceph: { ...config.storage.ceph, release } },
  };
}

/** Keeps deployment type and node count consistent whichever of the two was changed. */
export function normalizeCluster(cluster: Config['cluster'], patch: Partial<Config['cluster']>) {
  const next = { ...cluster, ...patch };
  if (patch.nodeCount !== undefined) {
    next.nodeCount = clamp(Math.round(patch.nodeCount), 1, MAX_NODES);
    if (patch.deployment === undefined)
      next.deployment = next.nodeCount === 1 ? 'standalone' : 'cluster';
  }
  if (next.deployment === 'standalone') next.nodeCount = 1;
  if (next.deployment === 'cluster' && next.nodeCount < 2) next.nodeCount = 3;
  return next;
}

/** The signature stays with the paper it is on: with the one that was downloaded, else with this one. */
function withSigned(
  handover: Handover | undefined,
  record: string | undefined,
  at: string,
): Handover | undefined {
  const kept = handover?.kept ?? (record && record.length <= MAX_RECORD ? { text: record, madeAt: at } : undefined); // prettier-ignore
  return kept ? { ...handover, kept: { ...kept, signedAt: at } } : handover;
}

/** The project as it is saved; while a prepared change is shown, with what was edited in it. */
export function pickProjectData(
  state: ProjectData & { preparing?: Preparing | undefined },
): ProjectData {
  if (state.preparing) return mainOf(pickProjectData({ ...state, preparing: undefined }), state.preparing); // prettier-ignore
  return {
    config: state.config,
    riskAcceptances: state.riskAcceptances,
    checklistState: state.checklistState,
    ...(state.testResults ? { testResults: state.testResults } : {}),
    ...(state.routinesDone ? { routinesDone: state.routinesDone } : {}),
    ...(state.recordSigned ? { recordSigned: state.recordSigned } : {}),
    ...(state.handover ? { handover: state.handover } : {}),
    ...(state.approval ? { approval: state.approval } : {}),
    ...(state.taskLog ? { taskLog: state.taskLog } : {}),
    servers: state.servers,
    guests: state.guests,
    ...(state.change ? { change: state.change } : {}),
    ...(state.prepared?.length ? { prepared: state.prepared } : {}),
    ...(state.asRuns ? { asRuns: state.asRuns } : {}),
    ...(state.history ? { history: state.history } : {}),
    ...(state.follows ? { follows: state.follows } : {}),
    ...(state.rebuild ? { rebuild: state.rebuild } : {}),
    ...(state.deployed ? { deployed: state.deployed } : {}),
    ...(state.ranWith && Object.keys(state.ranWith).length > 0 ? { ranWith: state.ranWith } : {}),
    ...(state.ready ? { ready: state.ready } : {}),
    ...(state.followsBackup ? { followsBackup: state.followsBackup } : {}),
    ...(state.devices ? { devices: state.devices } : {}),
    ...(state.backupServer ? { backupServer: state.backupServer } : {}),
    ...(state.updateRound ? { updateRound: state.updateRound } : {}),
    ...(state.leftRound ? { leftRound: state.leftRound } : {}),
    ...(state.nicRound ? { nicRound: state.nicRound } : {}),
    ...(state.moves ? { moves: state.moves } : {}),
    ...(state.services?.length ? { services: state.services } : {}),
    ...(state.restoreTests ? { restoreTests: state.restoreTests } : {}),
  };
}

/** Ticks without the change plan's (`change.` keys). */
/** What is known of a server that died: from now on every read knows less of it. */
function knownOf(s: Pick<ProjectState, 'servers'>, repair: Repair, before: Config) {
  const known = repair.kind === 'server' ? knownDead(before, s.servers, repair.node) : null;
  const had = repair.kind === 'server' ? [] : serialsOf(s.servers[String(repair.node)]);
  const disksWere = had.length > 0 ? diskRoles(s.servers[String(repair.node)]).slice(0, 512) : [];
  const host = nodeInfo(before, repair.node).hostname;
  const ceph = repair.kind === 'osd' ? Object.values(currentReads(s.servers)).find((f) => f.cephCluster)?.cephCluster : undefined; // prettier-ignore
  const osdsWere = ceph?.osds.flatMap((o) => (o.host === host ? [o.id] : []));
  const failed = repair.kind === 'server' ? failedBetween(before, s.servers, repair.node) : null;
  return { ...(failed && { failed }), ...(known && { known: structuredClone(known) }), ...(had.length > 0 && { had, disksWere }), ...(osdsWere && { osdsWere }) }; // prettier-ignore
}

/**
 * Prices, models and the currency are of the parts, not of the change somebody looked at with them:
 * cancelled, it takes along only its own lines (round 29).
 */
function orderKept(before: Config, now: Config, sent?: Sent): Pick<Config, 'order'> | object {
  const was = before.order ?? {};
  // Lines somebody added themselves, and ordered: they are on their way, whatever the design does.
  const mine = (now.order?.own ?? []).filter((x) => sent?.[x.id] && !was.own?.some((y) => y.id === x.id)); // prettier-ignore
  const is = omit(now.order ?? {}, 'own', 'sent', 'ordered');
  const order = {
    ...is,
    ...was,
    // By the part: what was there before stays as it was.
    ...((is.prices || was.prices) && { prices: { ...is.prices, ...was.prices } }),
    ...(mine.length > 0 && { own: [...(was.own ?? []), ...mine] }),
    ...((is.models || was.models) && { models: { ...is.models, ...was.models } }),
  };
  return Object.keys(order).length > 0 ? { order } : {};
}
/** Ordered for the change that was cancelled last: the next one begins with it. */
function onItsWay(s: Pick<ProjectState, 'history' | 'handover'>): Pick<Change, 'sent' | 'sentFor'> {
  const last = onTheWay(s).at(-1);
  return last ? { sent: last.sent, sentFor: last.sentFor ?? last.name } : {};
}
/** The history without the order a change has taken over. */
function handedOn(s: Pick<ProjectState, 'history' | 'handover'>): Pick<ProjectState, 'history'> {
  const last = onTheWay(s).at(-1);
  return last ? { history: s.history!.map((h) => (h === last ? omit(h, 'sent', 'sentFor') : h)) } : {}; // prettier-ignore
}

/** Of an order this change took over: what it did not need is on its way still. */
function restOfOrder(s: ProjectState): Pick<ChangeLog, 'sent' | 'sentFor'> {
  const { change, config, servers, guests } = s;
  if (!change?.sent || change.sentFor === undefined) return {};
  const lines = toOrder(orderOfChange(change, { config, servers, guests }, 'en'));
  const { less } = orderState(lines, change);
  const sent = Object.fromEntries(less.map((x) => [x.id, { ...change.sent![x.id]!, count: x.count }])); // prettier-ignore
  return less.length > 0 ? { sent, sentFor: change.sentFor } : {};
}

/** Which disk went out and which came in, for the history. */
function swapped(
  change: Change,
  servers: ProjectState['servers'],
): Partial<Pick<ChangeLog, 'disks'>> {
  const swap = swapOf(change, servers[String(change.repair?.node)]);
  const labels = (list: readonly { label: string }[]) => list.slice(0, 64).map((d) => d.label);
  return swap && swap.in.length + swap.out.length > 0 ? { disks: { out: labels(swap.out), in: labels(swap.in) } } : {}; // prettier-ignore
}

/** A size somebody has just emptied to type another one: the servers did not lose their memory. */
function withSizesKept(now: Config, known: Config): Config {
  const emptied = allNodes(known).some((n) => {
    const [a, b] = [nodeCompute(known, n.index), nodeCompute(now, n.index)];
    return (a.ramPerNodeGb > 0 && b.ramPerNodeGb === 0) || (a.cores > 0 && b.cores === 0);
  });
  return emptied ? { ...now, cluster: { ...now.cluster, compute: known.cluster.compute } } : now;
}

/** It was begun by another person than the one who is signed in. */
const isOfOther = (c: Change): boolean =>
  !!c.by && !!signedInAs() && c.by !== signedInAs().slice(0, 80);

function withoutChangeTicks(state: Record<string, boolean>): Record<string, boolean> {
  return Object.fromEntries(Object.entries(state).filter(([k]) => !k.startsWith('change.')));
}

type OfServers = Pick<ProjectData, 'config' | 'servers' | 'checklistState'> &
  Partial<Pick<ProjectData, 'testResults'>>;

/** A project with its servers in another order: the design, their reads and their ticks. */
function inOrder(p: OfServers, order: readonly number[]): OfServers {
  return {
    config: renumberServers(p.config, order),
    servers: renumberRecord(p.servers, order),
    checklistState: renumberKeys(p.checklistState, order),
    ...(p.testResults ? { testResults: renumberKeys(p.testResults, order) } : {}),
  };
}

/** Ticks for the steps that came to the deployment plan with a change. */
function setUpSince(
  before: Config,
  after: Config,
  servers: ProjectData['servers'],
): Record<string, boolean> {
  const keys = (c: Config) => {
    const p = buildDeploymentPlan(c, planNetwork(c), 'en', servers);
    return [...p.prepare, ...p.perNode.flat(), ...p.cluster].map((s) => s.key);
  };
  const had = new Set(keys(before));
  return Object.fromEntries(keys(after).flatMap((k) => (had.has(k) ? [] : [[k, true]])));
}

/** The state before a change without its ticks, a server that was moved for it back in place. */
function asBefore(p: OfServers, change: Change): OfServers {
  const order = orderBefore(change.before.cluster.nodeCount, change.moved);
  return inOrder({ ...p, checklistState: withoutChangeTicks(p.checklistState) }, order);
}

export function createProjectStore(
  storage?: StateStorage,
  now: () => Date = () => new Date(),
  /** Where the project of this tab lies; the list of the projects says it (projectLibrary.ts). */
  place: Place = { key: null },
) {
  const backend = () => storage ?? localStorage;
  const saving = savingState();
  /** Steps that were shown to be done: taken off by hand, their tick stays off. */
  const proven = new Set<string>();
  /** Somebody may only look at the open project (store/lookOnly.ts): then nothing changes it. */
  const guard = {
    blocked: () => false,
    refused: () => undefined as void,
    /** VMs lose their network by an edit, or come out in another one: whether it is wanted. */
    vms: (() => true) as (reach: GuestReach) => boolean,
  };
  /** Opening a project is no change of it. */
  let opening = false;
  const store = createStore<ProjectState>()(
    persist(
      (put, get): ProjectState => {
        const set: typeof put = (next) => {
          if (!opening && guard.blocked()) return guard.refused();
          put(next);
        };
        /** Somebody goes on with the open change: the reminder starts to count anew. */
        const touched = (s: ProjectState): Partial<ProjectState> => {
          const day = localDay(now());
          return s.change && !s.preparing && s.change.touched !== day
            ? { change: { ...s.change, touched: day } }
            : {};
        };
        /**
         * Applies a config change and bumps `meta.updatedAt`. In a running cluster without an
         * open change the first edit keeps the design before it, so that StrataProx can ask what
         * the edits are. `known`: what the servers or the user say of the cluster as it runs, or
         * nothing of it at all; it is no edit of that kind. Once the cluster is set up, an edit that
         * means work on it is held until somebody has said what it is (`answerHeld`).
         * `drawn`: names, cables and places in the design. Nobody is asked about them, but with a
         * change open they are part of it, so that cancelling it takes them back as well.
         */
        /** Something beside the design was changed: the project is of today all the same. */
        const touchProject = () =>
          set((s) => ({
            config: { ...s.config, meta: { ...s.config.meta, updatedAt: now().toISOString() } },
          }));
        /** The subnet of a planned network that is named after its VLAN; of one in use nothing moves. */
        const along = (
          subnet: string | undefined,
          was: number | undefined,
          now: number | undefined,
          gateway?: string,
          /** It came with the open change: no server has it. */
          fresh = false,
        ) => {
          const to = was === undefined || now === undefined || was === now || (isInUse(get()) && !fresh) ? null : subnetAlong(subnet, was, now); // prettier-ignore
          // Another network can have it: then this one keeps its own (round 30).
          const next = to && isSubnetFree(get().config, to) ? to : null;
          const router = next && gatewayAlong(gateway, was!, now!);
          return next ? { subnet: next, ...(router && { gateway: router }) } : {};
        };
        const setConfig = (
          fn: (c: Config) => Config,
          known: boolean | 'drawn' = false,
          /** What the edit makes of the guests: it goes with it, also when it is held first. */
          guests?: GuestEdit,
          /** Somebody has read what it does to the VMs already, and wants it. */
          answered = false,
        ) => {
          const s = get();
          const next = edited(s, fn, known, guests, answered);
          const then = guests && next.config ? guests(s.guests, s.config, next.config) : s.guests;
          // What the servers have already is no question; what is held is asked about there.
          if (known !== true && !answered && next.config && !guard.blocked() && !maySet(s, next.config, then)) return; // prettier-ignore
          set(then === s.guests ? next : { ...next, guests: then });
        };
        /** A port for remote maintenance whose address nobody knew: to say it is no change to it. */
        const isOpenPort = (id: string): boolean =>
          !get().change && !realPorts(get().config).some((p) => p.id === id && p.address);
        /** Whether the VMs may go where an edit puts them, though nobody moved them. */
        const maySet = (s: ProjectState, to: Config, now: Guest[]): boolean => {
          if (s.guests.length === 0 || (to.network === s.config.network && to.cluster === s.config.cluster)) return true; // prettier-ignore
          const homes = guestHomes(s.servers);
          const { moved, elsewhere } = guestReach(s.config, to, s.guests, { homes, now, ...(s.change && { runs: new Set(allNodes(s.change.before).map((n) => n.index)) }) }); // prettier-ignore
          // As long as nothing runs, a VLAN with another number is just another number.
          const real = isInUse(s) ? moved : moved.filter((m) => !m.into?.startsWith('vlan:'));
          return real.length + elsewhere.length === 0 || guard.vms({ moved: real, elsewhere });
        };
        const edited = (
          s: ProjectState,
          fn: (c: Config) => Config,
          known: boolean | 'drawn',
          guests?: GuestEdit,
          answered = false,
        ): Partial<ProjectState> => {
          // Cables on a switch somebody arranged keep their ports, also those that came later.
          const base = withPlacesKept(s.config, s.servers);
          const done = withUpsKept(base, fn(base));
          // What runs is not drawn anew; while its import is still being corrected, it is.
          const runs = !known && s.config.meta.running && (s.change || s.asRuns || isSettled(s));
          // In a change, against the switches as they stand: what it needs beyond them stays named.
          const stood = s.change?.before ?? s.asRuns ?? base;
          const drawn = (c: Config) => (runs ? withSwitchesDrawn(stood, c, s.servers) : c);
          const own =
            stable(done) === stable(base)
              ? fn(s.config)
              : withPlacesKept(
                  drawn(
                    withRacksKept(
                      base,
                      withMaintenanceKept(
                        base,
                        withJacksFound(base, withPlacesFitting(base, done, s.servers), s.servers),
                      ),
                    ),
                  ),
                  s.servers,
                );
          // The cluster is there: nothing changes before somebody has said what the edit is.
          // Also after an edit that was none, such as a number half typed.
          if (isSettled({ ...s, asRuns: undefined }))
            if (known === 'drawn' ? linksSwitches(s.config, own) : !known && isWork(s.config, own))
              return { held: { edit: fn, ...(guests && { guests }) } };
          if (isRepairing(s) && !answered && !known && isWork(s.config, own))
            return { held: { edit: fn, ...(guests && { guests }) } };
          const next = withGuestLoad(own, s.guests, s.servers, s.moves);
          // What is written on the documents is no part of the design: nothing gets out of date by it.
          if (stable({ ...s.config, report: null }) === stable({ ...next, report: null }))
            return { config: next };
          const config = { ...next, meta: { ...next.meta, updatedAt: now().toISOString() } };
          if (known === 'drawn' && s.change) return { config, ...touched(s) };
          // No part of an open change either: cancelling that must not take it along.
          if (known)
            return {
              config,
              ...(s.asRuns ? { asRuns: fn(s.asRuns) } : {}),
              ...(s.change ? { change: { ...s.change, before: fn(s.change.before) } } : {}),
            };
          if (!s.config.meta.running || s.change) return { config, ...touched(s) };
          // What is no work on the servers, such as how much data there will be, is so at once: the
          // papers show it, and taking back another edit does not take it along (round 25).
          const waits = s.asRuns !== undefined && isWork(s.asRuns, s.config);
          const ran = s.asRuns ?? s.config;
          // Nothing waits, and this is no work either: the design and the cluster are the same still. Kept as an
          // edit, it went away with the next change that was cancelled (round 28).
          if (
            !waits &&
            !isWork(s.config, own) &&
            !isWork(ran, own) &&
            withSizesKept(own, ran) === own
          )
            return { config, asRuns: undefined, ...touched(s) };
          const asRuns = !waits ? withSizesKept(s.config, ran) : isWork(s.config, own) ? s.asRuns : fn(s.asRuns!); // prettier-ignore
          return { config, asRuns, ...touched(s) };
        };
        /**
         * An edit that can be a number for the documents alone, such as the VLAN the switch gives a
         * port: nobody is asked then whether it is a change of the running cluster.
         */
        const noted = (fn: (c: Config) => Config) => {
          const { config } = get();
          return setConfig(fn, isInUse(get()) && !isWork(config, fn(config)) ? 'drawn' : false);
        };
        /** What is bought for an open change goes with it when it is cancelled (round 28). */
        const ofOrder = () => (get().change ? 'drawn' : true);
        /**
         * Tasks are about looking after the cluster, not about how it is built: they are no part
         * of an open change, and no edit that has to be explained.
         */
        const setTasks = (fn: (c: Config) => Config) => {
          const { ready, config } = get();
          const good = ready?.file !== undefined && ready.file >= config.meta.updatedAt;
          setConfig(fn, true);
          // The rescue file is about the design: a point of the handover makes it no older (round 31).
          if (good) set((s) => ({ ready: { ...s.ready, file: s.config.meta.updatedAt } }));
        };
        /**
         * After new reads or another config: remembers the guests that are there, and updates
         * their load when the design follows it.
         */
        let shownAs = place.key;
        const followGuests = () =>
          set((s) => {
            const guests = markSeen(s.guests, s.config, s.servers);
            const config = withGuestLoad(s.config, guests, s.servers, s.moves);
            // What it is compared with counts the same guests: that some are off now is no edit.
            const before = s.change && withGuestLoad(s.change.before, s.change.guests ?? guests, s.servers, s.moves); // prettier-ignore
            const asRuns = s.asRuns && withGuestLoad(s.asRuns, guests, s.servers, s.moves);
            return {
              ...(guests !== s.guests && { guests }),
              ...(config !== s.config && { config }),
              ...(s.change && before !== s.change.before && { change: { ...s.change, before: before! } }), // prettier-ignore
              ...(asRuns !== s.asRuns && { asRuns }),
            };
          });
        /** Reads replace each other: what the old one knew is remembered first. */
        const setServers = (fn: (servers: ProjectData['servers']) => ProjectData['servers']) => {
          followGuests();
          set((s) => ({ servers: fn(s.servers) }));
          followGuests();
        };

        return {
          ...newProject(now()),
          restoreError: null,
          restoredFrom: null,

          updateMeta: (patch) => {
            const { name } = patch;
            // The project is called so, whatever is prepared in it.
            if (name)
              set(({ preparing: p }) => {
                if (!p) return {};
                const { config } = p.main;
                const main = { ...p.main, config: { ...config, meta: { ...config.meta, name } } };
                return { preparing: { ...p, main } };
              });
            setConfig((c) => ({ ...c, meta: { ...c.meta, ...patch } }), !('pveVersion' in patch));
          },
          updateCluster: (patch) =>
            setConfig((c) => {
              const count = (x: Config) => (x.cluster.deployment === 'cluster' ? x.cluster.nodeCount : 1); // prettier-ignore
              const first = patch.qdevice === 'available' && c.cluster.qdevice === 'none';
              const placed = first ? withQdeviceRoom(c) : c;
              const counted = { ...placed, cluster: normalizeCluster(c.cluster, patch) };
              // A change to servers that are there names every step itself.
              const { change } = get();
              const next = change
                ? withStoragesOfServers(counted, change.before, count(c))
                : withSuggestions(counted, c);
              return count(next) > count(c) ? withFreeServers(next, count(c)) : next;
            }),
          updateCompute: (patch) =>
            setConfig((c) => ({
              ...c,
              cluster: { ...c.cluster, compute: { ...c.cluster.compute, ...patch } },
            })),
          updateInstall: (patch) =>
            setConfig((c) => ({ ...c, install: { ...c.install, ...patch } })),
          updateOperations: (patch) =>
            setTasks((c) => ({ ...c, operations: { ...c.operations, ...patch } })),
          updateSecurity: (patch) =>
            setConfig((c) => ({ ...c, security: { ...c.security, ...patch } })),
          updateNotifications: (patch) =>
            setConfig((c) => {
              const notifications = { ...c.notifications, ...patch };
              if (!notifications.more?.length) Reflect.deleteProperty(notifications, 'more');
              return { ...c, notifications };
            }),
          updateReport: (patch) =>
            setConfig((c) => ({ ...c, report: { ...c.report, ...patch } }), true),
          updateMigration: (patch) =>
            setConfig((c) => {
              const migration = { ...c.migration, ...patch };
              // Another number than the list has: its size does not stand for all of them any more.
              if (patch.vms !== undefined && patch.vms !== (get().moves?.length ?? 0))
                delete migration.gb;
              return { ...c, migration };
            }),
          updateWindows: (patch) =>
            setConfig((c) => ({ ...c, windows: { ...c.windows, ...patch } })),
          updatePower: (patch) => setConfig((c) => ({ ...c, power: { ...c.power, ...patch } })),
          updateMonitoring: (patch) =>
            setConfig((c) => {
              const monitoring = { ...c.monitoring, ...patch } as Config['monitoring'];
              // The port belongs to the system: another one has its own.
              if (patch.system && patch.system !== c.monitoring.system) delete monitoring.port;
              for (const k of ['port', 'organization', 'bucket'] as const)
                if (monitoring[k] === undefined) delete monitoring[k];
              return { ...c, monitoring };
            }),
          changeRooms: (edit, quiet = false) => setConfig(edit, quiet && 'drawn'),
          // Nothing on the servers depends on it, so it is no edit of a cluster that runs.
          updateRacks: (patch) =>
            setConfig((c) => {
              const racks = Object.fromEntries(
                Object.entries({ ...(c.racks ?? { use: 'existing' }), ...patch }).filter(
                  ([, v]) =>
                    v !== undefined && !(typeof v === 'object' && Object.keys(v).length === 0),
                ),
              ) as RacksConfig;
              return { ...c, racks };
            }, 'drawn'),
          coverGuests: (way, ids) => {
            // One moment for all of them: else the design would differ from what runs by it.
            const at = now();
            const covered = (c: Config) => withCovered(c, way, ids, at);
            setConfig(covered, true);
            // The servers have it from now on: it is no edit of the design, and none of the change.
            set((s) => ({
              ...(s.change && { change: { ...s.change, before: covered(s.change.before) } }), // prettier-ignore
              ...(s.asRuns && { asRuns: covered(s.asRuns) }),
            }));
          },
          setSwitchFaces: (switchFaces) =>
            setConfig((c) => {
              const next = { ...c, switchFaces: switchFaces! };
              if (!switchFaces) delete (next as Partial<Config>).switchFaces;
              return next;
            }, 'drawn'),
          updateRooms: (patch) => setConfig((c) => ({ ...c, rooms: { ...c.rooms, ...patch } })),
          takeStartValues: (values) => setConfig((c) => withStartValues(c, values)),
          updateNetwork: (patch) =>
            setConfig((c) =>
              withColorKept(
                { ...c, network: { ...c.network, ...patch } },
                c.network.oob.vlan,
                patch.oob?.vlan,
              ),
            ),
          setBridge: (name) => setConfig((c) => withBridge(c, name), false, guestsOnBridge),
          setStack: (stack) =>
            setConfig(
              (c) => withStack(c, stack),
              false,
              (guests, was, now) => {
                // Guests that are only planned stay in their network, which has another name now.
                const after = vmNetworkIds(now);
                if (was.network.stack === now.network.stack) return guests;
                return [...vmNetworkIds(was)].reduce((all, [vlan, id]) => {
                  const to = after.get(vlan);
                  return to ? guestsInNewVlan(all, id, to) : all;
                }, guests);
              },
            ),
          addBridge: () => setConfig(addBridge),
          addServerNet: () => setConfig((c) => addServerNet(c)),
          changeServerNet: (id, patch) =>
            setConfig((c) => {
              const was = c.network.serverNets?.find((n) => n.id === id);
              const next = changeServerNet(c, id, patch);
              return was && next !== c ? withColorKept(next, was.vlan, patch.vlan) : next;
            }),
          removeServerNet: (id) =>
            setConfig((c) => {
              const was = c.network.serverNets?.find((n) => n.id === id);
              return was ? withPortVlansMoved(removeServerNet(c, id), was.vlan, null) : c;
            }),
          moveServerNetwork: (what, to) => setConfig((c) => withSeat(c, what, to)),
          addVlanInstead: (bridge, vlan, on) =>
            setConfig((c) => vlanInstead(c, vlan, on, bridge, get().guests)),
          addGuestVlan: () => setConfig((c) => addGuestVlan(c, get().guests)),
          changeGuestVlan: (vlan, patch) =>
            setConfig(
              (c) =>
                withColorKept(
                  changeGuestVlan(c, vlan, {
                    ...patch,
                    ...along(
                      c.network.guestVlans?.find((v) => v.vlan === vlan)?.subnet,
                      vlan,
                      patch.vlan,
                      undefined,
                      !!(get().change?.before ?? get().asRuns) && !(get().change?.before ?? get().asRuns)!.network.guestVlans?.some((v) => v.vlan === vlan), // prettier-ignore
                    ),
                  }),
                  vlan,
                  patch.vlan,
                ),
              false,
              // Guests planned in it go along when its number changes.
              (guests, was, now) =>
                patch.vlan !== undefined && patch.vlan !== vlan && was !== now
                  ? guestsInNewVlan(guests, guestVlanId(was, vlan), guestVlanId(now, patch.vlan))
                  : guests,
            ),
          removeGuestVlan: (vlan) =>
            setConfig((c) => withPortVlansMoved(removeGuestVlan(c, vlan), vlan, null)),
          changeBridge: (name, patch) =>
            setConfig(
              (c) => changeBridge(c, name, patch),
              false,
              (guests, _, now) => {
                const to = patch.name;
                return to && to !== name && moreBridges(now).some((b) => b.name === to)
                  ? guestsRenamed(guests, name, to)
                  : guests;
              },
            ),
          moveBridge: (name, port, node) => setConfig((c) => moveBridge(c, name, port, node)),
          removeBridge: (name) => setConfig((c) => removeBridge(c, name)),
          updateSwitch: (patch) =>
            setConfig((c) => ({
              ...c,
              network: { ...c.network, switch: { ...c.network.switch, ...patch } },
            })),
          updateAddressing: (patch) =>
            setConfig((c) => ({
              ...c,
              network: { ...c.network, addressing: { ...c.network.addressing, ...patch } },
            })),
          setDeviceAddresses: (entries) =>
            setConfig(
              (c) => withDeviceAddresses(c, entries),
              // The servers know nothing of a device of one's own.
              entries.every((e) => e.ref.kind === 'own'),
            ),
          addDevice: (what, address) =>
            setConfig((c) => withAddedDevice(c, what, address), 'drawn'),
          renameDevice: (id, name) => setConfig((c) => renameOwnDevice(c, id, name), 'drawn'),
          removeDevice: (id) => setConfig((c) => removeOwnDevice(c, id), 'drawn'),
          setVlanColor: (key, color) => setConfig((c) => withVlanColor(c, key, color), 'drawn'),
          setServerAddress: (node, ip) => setConfig((c) => withServerAddress(c, node, ip)),
          setBmcAddress: (node, ip) =>
            setConfig((c) => withBmcAddress(c, node, ip), isOpenPort(`bmc-${node}`)),
          setOwnPort: (id, has) => setConfig((c) => withOwnPort(c, id, has)),
          swapMaintenancePorts: (a, b) =>
            setConfig((c) => {
              const at = (id: string) => oobPlan(c).ports.find((p) => p.id === id)?.address ?? null;
              const [x, y] = [at(a), at(b)];
              return x && y ? withPortAddress(withPortAddress(c, a, y), b, x) : c;
            }),
          setMaintenancePort: (id, ip) =>
            setConfig((c) => withMaintenancePort(c, id, ip), isOpenPort(id)),
          updateVlan: (role, patch) =>
            noted((c) => {
              const numbered = patch.id === undefined ? c : withNumber(c, role, patch.id);
              return withNetworkMoved(
                c,
                withColorKept(
                  withVlan(numbered, role, patch),
                  c.network.addressing.vlans[role].id,
                  patch.id,
                ),
                role,
              );
            }),
          setBridgeNumber: (name, vlan) => noted((c) => withBridgeNumber(c, name, vlan)),
          removeNetwork: (role, owner) => setConfig((c) => withoutNetwork(c, role, owner)),
          ownNetwork: (role) => setConfig((c) => withOwnNetwork(c, role)),
          separateNetwork: (role) => setConfig((c) => withOwnVlan(c, role)),
          addNicGroup: (group = DEFAULT_NIC_GROUP) =>
            setConfig((c) =>
              c.network.nicGroups.length >= MAX_NIC_GROUPS
                ? c
                : { ...c, network: { ...c.network, nicGroups: [...c.network.nicGroups, group] } },
            ),
          updateNicGroup: (index, patch) =>
            setConfig((c) => {
              const next = {
                ...c,
                network: {
                  ...c.network,
                  nicGroups: c.network.nicGroups.map((g, i) =>
                    i === index ? { ...g, ...patch } : g,
                  ),
                },
              };
              return patch.speed ? withStorageKept(c, next) : next;
            }),
          setNicName: (group, position, name) =>
            setConfig((c) => ({
              ...c,
              network: {
                ...c.network,
                nicGroups: c.network.nicGroups.map((g, i) => {
                  if (i !== group) return g;
                  const names = [...(g.names ?? [])];
                  while (names.length <= position) names.push('');
                  names[position] = name;
                  while (names.length > 0 && names.at(-1) === '') names.pop();
                  return names.length ? { ...g, names } : { count: g.count, speed: g.speed };
                }),
              },
            })),
          updateSdn: (patch) =>
            setConfig((c) => ({
              ...c,
              network: { ...c.network, sdn: { ...c.network.sdn, ...patch } },
            })),
          // It says how the networks are connected and changes nothing on the servers.
          setRouter: (router) =>
            setConfig((c) => {
              const network = { ...c.network, router };
              if (!router) Reflect.deleteProperty(network, 'router');
              return { ...c, network };
            }, true),
          addVnet: () =>
            setConfig((c) => {
              const sdn = c.network.sdn;
              if (sdn.vnets.length >= MAX_VNETS) return c;
              const tags = sdn.vnets.map((v) => v.tag);
              // Also those of the servers, and those VMs are in without a VNet (round 31).
              const taken = sdn.zoneType === 'vlan' ? new Set([...takenVlans(c), ...usedByGuests(c, get().guests)]) : new Set(tags); // prettier-ignore
              const ids = new Set(sdn.vnets.map((v) => v.id));
              // Next free tag in steps of 10 above the highest one (100, 110, …).
              let tag = tags.length ? Math.max(...tags) + 10 : 100;
              while (taken.has(tag)) tag += 10;
              if (sdn.zoneType === 'vlan' && tag > 4094) {
                tag = 2;
                while (taken.has(tag)) tag++;
              }
              let id = `vnet${tag}`.slice(0, 8);
              for (let n = 1; ids.has(id); n++) id = `vnet${n}`;
              // 10.10.110.0/24 for VLAN 110, where the others are like that.
              const like = sdn.vnets.map((v) => /^(\d+\.\d+)\.(\d+)\.0\/24$/.exec(v.subnet) ?? []).find((m, i) => Number(m[2]) === sdn.vnets[i]!.tag); // prettier-ignore
              const subnet = like && tag < 256 ? `${like[1]}.${tag}.0/24` : '';
              const vnet: Vnet = { id, alias: '', tag, subnet, gateway: '', snat: false };
              return {
                ...c,
                network: { ...c.network, sdn: { ...sdn, vnets: [...sdn.vnets, vnet] } },
              };
            }),
          updateVnet: (index, patch) => {
            const { config, guests } = get();
            const old = config.network.sdn.vnets[index];
            // The suggested ID goes along with the VLAN, as long as nothing else names it.
            const runs = get().change?.before ?? get().asRuns;
            const fresh = old !== undefined && runs !== undefined && !runs.network.sdn.vnets.some((v) => v.id === old.id); // prettier-ignore
            const free =
              old !== undefined &&
              patch.tag !== undefined &&
              patch.id === undefined &&
              old.id === `vnet${old.tag}` &&
              (fresh || !isInUse(get())) &&
              JSON.stringify([config, guests]).split(`"${old.id}"`).length === 2 &&
              !config.network.sdn.vnets.some((v) => v.id === `vnet${patch.tag}`);
            const named = free && `vnet${patch.tag}`.length <= 8 ? { ...patch, id: `vnet${patch.tag}` } : patch; // prettier-ignore
            const all = {
              ...along(old?.subnet, old?.tag, patch.tag, old?.gateway, fresh),
              ...named,
            };
            const withPatch = (c: Config): Config => ({
              ...c,
              network: {
                ...c.network,
                sdn: {
                  ...c.network.sdn,
                  vnets: c.network.sdn.vnets.map((v, i) => (i === index ? { ...v, ...all } : v)),
                },
              },
            });
            setConfig(
              (c) => withColorKept(withPatch(c), old?.tag, patch.tag),
              false,
              // Under its new name it is the same network for the VMs in it.
              (all, _, now) =>
                old &&
                patch.id &&
                patch.id !== old.id &&
                now.network.sdn.vnets[index]?.id === patch.id
                  ? guestsRenamed(all, old.id, patch.id)
                  : all,
            );
          },
          removeVnet: (index) =>
            setConfig((c) => ({
              ...c,
              network: {
                ...c.network,
                sdn: { ...c.network.sdn, vnets: c.network.sdn.vnets.filter((_, i) => i !== index) },
              },
            })),
          setNoCable: (node, ref, on) => setConfig((c) => withoutCable(c, node, ref, on), 'drawn'),
          removeNicGroup: (index) =>
            setConfig((c) => {
              if (c.network.nicGroups.length <= 1) return c;
              const network = {
                ...c.network,
                nicGroups: c.network.nicGroups.filter((_, i) => i !== index),
              };
              network.cables = cablesWithoutRow(c.network.cables, index);
              if (!network.cables) delete network.cables;
              network.noCable = noCableWithoutRow(c, index);
              if (!network.noCable) delete network.noCable;
              delete network.portSwitch;
              delete network.nodeSwitches;
              Object.assign(network, switchesWithoutRow(c, index));
              // Port references are `group.position`: drop the group, shift the later ones.
              if (c.network.portLayout) {
                network.portLayout = c.network.portLayout
                  .map((link) => ({
                    ...link,
                    ports: link.ports.flatMap((ref) => {
                      const [g, p] = ref.split('.').map(Number) as [number, number];
                      if (g === index) return [];
                      return [`${g > index ? g - 1 : g}.${p}`];
                    }),
                  }))
                  .filter((link) => link.ports.length > 0);
              }
              if (c.network.nodeNicNames) {
                network.nodeNicNames = Object.fromEntries(
                  Object.entries(c.network.nodeNicNames).map(([node, groups]) => [
                    node,
                    groups.filter((_, i) => i !== index),
                  ]),
                );
              }
              const faces = placesWithoutRow(c, index);
              const next = { ...c, network, ...(faces && { switchFaces: faces }) };
              // What was on ports that are gone is placed where it runs now.
              const lost = c.network.portLayout?.some((l) => l.roles.length > 0 && l.ports.every((p) => p.startsWith(`${index}.`))); // prettier-ignore
              return lost ? withLayout(next, explicitLayout(next)) : next;
            }),
          setPortLayout: (portLayout, node) =>
            setConfig((c) =>
              // Given back: as it would be arranged today, not as long ago.
              portLayout || node !== undefined
                ? withPortSettings(c, { portLayout }, node)
                : withAutoPorts(withPortSettings(c, { portLayout })),
            ),
          // The order list says nothing about how the cluster runs, so it is no edit of it.
          setOrderModel: (line, model) =>
            setConfig((c) => withLineModel(c, line, model), ofOrder()),
          setOrderPrice: (line, price) => setConfig((c) => withPrice(c, line, price), ofOrder()),
          setCurrency: (currency) => setConfig((c) => withOrder(c, { currency }), ofOrder()),
          setVat: (vat) => setConfig((c) => withOrder(c, { vat } as OrderConfig), ofOrder()),
          setOrderThere: (line, there, usual) =>
            setConfig((c) => withThere(c, line, there, usual), ofOrder()),
          changeOrder: (edit) => setConfig(edit, ofOrder()),
          setOrdered: (list) => {
            const { change, config } = get();
            // What has arrived of it stays so when something more is ordered.
            const old = (change && config.meta.running ? change.sent : config.order?.sent) ?? {};
            const sent = list && (Object.fromEntries(Object.entries(list).map(([k, x]) => [k, { ...x, ...(old[k]?.came && { came: old[k].came }), ...(old[k]?.cost !== undefined && { cost: old[k].cost }) }])) as Sent); // prettier-ignore
            // What was ordered for a change is kept with it.
            if (change && get().config.meta.running)
              return set({ change: { ...omit(change, 'sent'), ...(sent && { sent }) } });
            setConfig((c) => withOrder(c, { ordered: undefined, sent: sent ?? undefined }), true);
          },
          setArrived: (line, patch) => {
            const { change, config } = get();
            const ofChange = change && config.meta.running;
            const sent = ofChange ? change.sent : config.order?.sent;
            const was = sent?.[line];
            if (!was) return;
            const one = { ...was, ...patch };
            if (one.cost === undefined) delete one.cost;
            const next = { ...sent, [line]: one as Sent[string] };
            if (ofChange) set({ change: { ...change, sent: next } });
            else setConfig((c) => withOrder(c, { sent: next }), true);
          },
          setServerThere: (node, there) =>
            setConfig(
              (c) => withServerThere(c, node, there, there ? heldBy(c, planNetwork(c), node) : undefined), // prettier-ignore
              true,
            ),
          saveOwnPart: (part, id) => setConfig((c) => withOwnPart(c, part, id), ofOrder()),
          removeOwnPart: (id) => setConfig((c) => withoutOwnPart(c, id), ofOrder()),
          // What a switch is called changes nothing on the servers; a server's own name does.
          setDeviceName: (key, name) =>
            setConfig(
              (c) => withDeviceName(c, key, name),
              key.startsWith('server-') ? false : 'drawn',
            ),
          setOrderExact: (line, yes) => setConfig((c) => withExact(c, line, yes), ofOrder()),
          setOrderDelivery: (patch) => setConfig((c) => withDelivery(c, patch), true),
          setDeviceCable: (key, patch) => setConfig((c) => withDeviceCable(c, key, patch), 'drawn'),
          changeSwitches: (edit, quiet = false) => setConfig(edit, quiet && 'drawn'),
          changeStorages: (edit, quiet = false) =>
            setConfig(edit, quiet === 'fact' ? true : quiet && 'drawn'),
          changeHardware: (edit) => setConfig(edit),
          setPortCables: (refs, patch, node) =>
            setConfig((c) => withPortCables(c, refs, patch, node), 'drawn'),
          updateStorage: (patch) =>
            setConfig((c) => {
              const storage = { ...c.storage, ...patch };
              // The planned data belongs to the guests: it follows them to another storage type.
              const ceph = storage.primary === 'ceph';
              if (ceph !== (c.storage.primary === 'ceph')) {
                if (ceph && c.storage.plannedDataTb > 0)
                  storage.ceph = { ...storage.ceph, plannedDataTb: c.storage.plannedDataTb };
                if (!ceph && c.storage.ceph.plannedDataTb > 0)
                  storage.plannedDataTb = c.storage.ceph.plannedDataTb;
              }
              const next = { ...c, storage };
              // What nobody has chosen must not take the number of a network that is there (round 28).
              const mine = ceph && c.storage.primary !== 'ceph' && !c.meta.running ? (['cephPublic', 'cephCluster'] as const).filter((r) => isTaken(next, r)) : []; // prettier-ignore
              return mine.reduce((x, role) => withOwnNetwork(x, role), next);
            }),
          updateCeph: (patch) =>
            setConfig((c) => ({
              ...c,
              storage: { ...c.storage, ceph: { ...c.storage.ceph, ...patch } },
            })),
          setCephNode: (node, layout) =>
            setConfig((c) => {
              const nodes = { ...c.storage.ceph.nodes };
              if (layout) nodes[String(node)] = layout;
              else delete nodes[String(node)];
              const ceph = { ...c.storage.ceph, nodes };
              if (Object.keys(nodes).length === 0) Reflect.deleteProperty(ceph, 'nodes');
              return { ...c, storage: { ...c.storage, ceph } };
            }),
          setNodeNicName: (node, group, position, name) =>
            setConfig((c) => withNodeNicName(c, node, group, position, name)),
          namePort: (node, group, position, name) =>
            setConfig((c) => withPortNamed(c, node, group, position, name)),
          setSocket: (node, port, socket) =>
            setConfig((c) => withSocket(c, node, port, socket), 'drawn'),
          hearSwitches: (node, list) =>
            set((s) => {
              if (!s.servers[String(node)]) return {};
              const { config, servers } = withSwitchesHeard(s.config, s.servers, node, list);
              const meta = { ...config.meta, updatedAt: now().toISOString() };
              // An edit of the design like the others: “Undo” takes it back.
              return { config: { ...config, meta }, servers, reordered: {} };
            }),
          changeAdmin: (edit) => setConfig(edit),
          changeBackup: (edit) => setConfig(edit),
          updateBackup: (patch) => setConfig((c) => ({ ...c, backup: { ...c.backup, ...patch } })),
          updateFeatures: (patch) =>
            setConfig((c) => ({
              ...c,
              backup: { ...c.backup, features: { ...c.backup.features, ...patch } },
            })),

          acceptRisk: (ruleId, acceptance) =>
            set((s) => ({
              riskAcceptances: {
                ...s.riskAcceptances,
                [ruleId]: {
                  ...acceptance,
                  reason: acceptance.reason.trim(),
                  acceptedAt: now().toISOString(),
                },
              },
            })),
          revokeRisk: (ruleId) =>
            set((s) => {
              const rest = { ...s.riskAcceptances };
              delete rest[ruleId];
              return { riskAcceptances: rest };
            }),

          solve: (config, change) => {
            // Edits nobody has explained yet are part of the change, never of what runs.
            if (change) get().startChange(change, { fromEdits: true });
            setConfig(() => config);
          },
          answerQuestion: (id, answer) => setConfig((c) => withAnswer(c, id, answer), true),

          hideCheck: (ruleId, fingerprint) => {
            const hide = (c: Config): Config => {
              const { hidden = {}, ...meta } = c.meta;
              const next = Object.fromEntries(
                Object.entries(hidden).filter(([id]) => id !== ruleId),
              );
              if (fingerprint !== null) next[ruleId] = fingerprint;
              return {
                ...c,
                meta: { ...meta, ...(Object.keys(next).length > 0 ? { hidden: next } : {}) },
              };
            };
            setConfig(hide, true);
          },

          confirmDesign: (id) =>
            setConfig(
              (c) => ({
                ...c,
                meta: { ...c.meta, confirmed: [...new Set([...(c.meta.confirmed ?? []), id])] },
              }),
              true,
            ),

          setChecklistStep: (stepId, done) =>
            set((s) => ({
              checklistState:
                done || proven.has(stepId)
                  ? { ...s.checklistState, [stepId]: done }
                  : // Ticked by mistake before it was done: as if nobody had touched it.
                    Object.fromEntries(
                      Object.entries(s.checklistState).filter(([id]) => id !== stepId),
                    ),
              ...(stepId.startsWith('change.') ? touched(s) : {}),
            })),
          untickSteps: (stepIds) =>
            set((s) => ({ checklistState: omit(s.checklistState, ...stepIds) })),
          tickSteps: (stepIds) => {
            stepIds.forEach((id) => proven.add(id));
            const { checklistState } = get();
            const fresh = stepIds.filter((id) => checklistState[id] === undefined);
            if (fresh.length === 0) return;
            set({
              checklistState: {
                ...checklistState,
                ...Object.fromEntries(fresh.map((id) => [id, true])),
              },
            });
          },
          forgetSetup: (node) =>
            set((s) => {
              const servers = { ...s.servers };
              delete servers[String(node)];
              const of = (id: string) =>
                id.endsWith(`@${node}`) || id === 'cluster.join' || id === 'cluster.verify';
              return {
                servers,
                checklistState: Object.fromEntries(
                  Object.entries(s.checklistState).filter(([id]) => !of(id)),
                ),
              };
            }),
          setOutdated: (nodes, outdated, stepKeys = []) => {
            set((s) => {
              const servers = { ...s.servers };
              for (const n of nodes) {
                const facts = servers[String(n)];
                if (facts) servers[String(n)] = { ...facts, outdated: outdated || undefined };
              }
              const gone = new Set(stepKeys);
              // All servers start anew, and the guests with them: they are planned again.
              const anew = outdated && Object.keys(currentReads(servers)).length === 0;
              return {
                servers,
                ...(anew ? { guests: s.guests.map(planAgain) } : {}),
                checklistState: Object.fromEntries(
                  Object.entries(s.checklistState).filter(([id]) => !gone.has(id)),
                ),
              };
            });
            followGuests();
          },
          fileAgain: () =>
            set((s) => ({
              checklistState: { ...s.checklistState, [FILED]: true },
              history: s.history?.map((h) => {
                const filed = { ...h };
                delete filed.unfiled;
                return filed;
              }),
            })),
          resetChecklist: () => {
            // The change would be left without the cluster it is for.
            if (get().change && isInUse(get())) return;
            set({
              checklistState: {},
              testResults: undefined,
              routinesDone: undefined,
              recordSigned: undefined,
              handover: undefined,
              taskLog: undefined,
              // It is set up from the beginning: the design is a plan again.
              deployed: undefined,
              ranWith: undefined,
            });
          },
          recordTest: (
            stepId,
            result,
            note,
            { at = now().toISOString(), who = signedInAs() } = {},
          ) =>
            set((s) => ({
              // The routine asks for the same: done once, its turn is a quarter later.
              ...(stepId === 'validate.restore' && result === 'passed'
                ? {
                    routinesDone: {
                      ...s.routinesDone,
                      'operate.restore-test': localDay(new Date(at)),
                    },
                  }
                : {}),
              checklistState: { ...s.checklistState, [stepId]: result === 'passed' },
              testResults: {
                ...s.testResults,
                [stepId]: { result, note: note.trim().slice(0, 1000), at, ...(who.trim() && { who: who.trim().slice(0, 80) }) }, // prettier-ignore
              },
            })),
          recordRoutine: (stepId, day, entry = {}) =>
            set((s) => {
              const log = s.taskLog ?? [];
              if (!day) {
                // Back to the time before the newest entry; a date without one just goes.
                // Never one somebody else has made: only one's own, or one of nobody.
                const { who: me = '' } = entry;
                const mine = me ? log.filter((e) => !e.who || e.who === me) : log;
                const newest = newestEntries(mine).get(stepId);
                if (!newest && log.some((e) => e.task === stepId)) return {};
                return withLog(s, stepId, newest ? log.filter((e) => e !== newest) : log);
              }
              const { title = '', who = '', result = 'ok', note = '' } = entry;
              const next = { task: stepId, title, day, who, result, note };
              return withLog(s, stepId, [...log, next]);
            }),
          completeByRead: () => {
            if (get().preparing) return;
            set((s) => {
              const here = (c: Config) => withVlansInUse(c, s.guests);
              const before = s.change && here(s.change.before);
              // Somebody takes it out with the open change: then it stays out of the target.
              const config = s.change && before !== s.change.before && JSON.stringify(s.change.before.network.guestVlans) !== JSON.stringify(s.config.network.guestVlans) ? s.config : here(s.config); // prettier-ignore
              const asRuns = s.asRuns && here(s.asRuns);
              return { ...(config !== s.config && { config }), ...(asRuns && asRuns !== s.asRuns && { asRuns }), ...(before && before !== s.change!.before && { change: { ...s.change!, before } }) }; // prettier-ignore
            });
            const next = completeTasks(pickProjectData(get()), now());
            if (!next) return;
            const { taskLog, routinesDone, checklistState } = next;
            set({ taskLog, routinesDone, checklistState });
          },
          forgetName: (who) =>
            set((s) =>
              s.taskLog
                ? { taskLog: s.taskLog.map((e) => (e.who === who ? { ...e, who: '' } : e)) }
                : {},
            ),
          deleteLogEntry: (index) =>
            set((s) => {
              const gone = s.taskLog?.[index];
              return gone
                ? withLog(
                    s,
                    gone.task,
                    s.taskLog!.filter((e) => e !== gone),
                  )
                : {};
            }),
          adjustTask: (id, patch) => setTasks((c) => withAdjustment(c, id, patch)),
          saveTask: (task) => {
            const known = (get().taskLog ?? []).map((e) => e.task);
            const id = task.id ?? nextTaskId(get().config, known);
            if ((get().config.operations.own?.length ?? 0) >= MAX_OWN_TASKS && !task.id) return;
            setTasks((c) => withOwnTask(c, { ...task, id }));
          },
          deleteTask: (id) => {
            setTasks((c) => withoutOwnTask(c, id));
            set((s) => {
              return {
                routinesDone: without(s.routinesDone, id),
                checklistState: without(s.checklistState, id),
              };
            });
          },
          clearTest: (stepId) =>
            set((s) => {
              const testResults = { ...s.testResults };
              delete testResults[stepId];
              return { testResults, checklistState: { ...s.checklistState, [stepId]: false } };
            }),

          applyServer: (node, facts) => {
            const { change, asRuns, config, servers } = get();
            const next = applyServer(config, node, facts, servers);
            // What a server says must fit into a project, or it could not be opened again.
            if (ProjectConfigSchema.safeParse(next).success)
              set({
                config: withGuestLoad(
                  { ...next, meta: { ...next.meta, updatedAt: now().toISOString() } },
                  get().guests,
                  servers,
                  get().moves,
                ),
                // During a change it can be the target already: the state before stays.
                ...(asRuns && !change ? { asRuns: applyServer(asRuns, node, facts, servers) } : {}),
              });
            get().storeServer(node, facts);
          },
          takeBareServers: (list, installs = false) => {
            const { guests, moves } = get();
            const { config, heard } = withMachinesMoved(get().config, get().servers, list);
            const servers = withoutMoved(get().servers, list);
            const read = withBareServers(config, list, servers);
            const next =
              installs && chosenPath(read.install, read.meta.mode) === null
                ? { ...read, install: { ...read.install, ...installChoice('iso') } }
                : read;
            const kept = list.map((x) => [String(x.node), keptAs(next, x)] as const);
            let all = { ...servers, ...Object.fromEntries(kept) };
            let design = next;
            // The cables are at the machine: the design has them where they are.
            for (const { node } of list) {
              const said = heard[String(node)];
              if (!said) continue;
              const ports = said.map((n) => ({ nic: n.nic, name: n.name, port: n.port ?? '' }));
              ({ config: design, servers: all } = withSwitchesHeard(design, all, node, ports));
            }
            set({
              config: withGuestLoad(
                { ...design, meta: { ...next.meta, updatedAt: now().toISOString() } },
                guests,
                all,
                moves,
              ),
              servers: all,
              // It changes the design, so “Undo” takes the reads back with it.
              reordered: {},
            });
          },
          planServersIn: (net, first) => setConfig((c) => withServersIn(c, net, first)),
          takeFromServers: (parts) => {
            const { change, asRuns, config, servers } = get();
            // The state before a change stays as it was.
            if (change) return;
            const known = currentReads(servers);
            const taken = (from: ProjectConfig) =>
              parts.reduce((c, { node, what }) => {
                const facts = known[String(node)];
                return facts ? takeFromServer(c, node, facts, what, known) : c;
              }, from);
            const next = taken(config);
            if (!ProjectConfigSchema.safeParse(next).success) return;
            next.meta.updatedAt = now().toISOString();
            set({
              config: withGuestLoad(next, get().guests, servers, get().moves),
              guests: guestsOnBridge(get().guests, config, next),
              // It says how the cluster is, so it is no edit that still has to be carried out.
              ...(asRuns ? { asRuns: taken(asRuns) } : {}),
            });
          },
          storeServer: (node, facts) => {
            setServers((all) => ({
              ...all,
              [String(node)]: keepKnown(all[String(node)], facts),
            }));
            set((s) => ({ servers: outagesAfter(s, s.servers, node) }));
            // Which Ceph runs is a fact, and new servers have to get the same. So is a link.
            set(({ servers, config, asRuns, change }) => {
              const seen = (c: Config) => withCablesSeen(withCephRelease(c, servers), node, facts);
              return {
                config: seen(config),
                ...(asRuns && { asRuns: seen(asRuns) }),
                ...(change && { change: { ...change, before: seen(change.before) } }),
              };
            });
          },
          removeServers: (nodes) => {
            set((s) => {
              // On a cluster that runs, it is a change with steps: startRemoval.
              if (s.change || s.preparing || isInUse(s)) return {};
              const gone = goneServers(s.config, nodes);
              if (gone.length === 0) return {};
              const count = serverCount(s.config);
              const left = count - gone.length;
              const turned = inOrder(s, goneLast(count, gone));
              const base = withPlacesKept(s.config, s.servers);
              const less = withUpsKept(base, withSuggestions(withoutServers(base, gone), base));
              const config = withRacksKept(base, withMaintenanceKept(base, less));
              return {
                config: { ...config, meta: { ...config.meta, updatedAt: now().toISOString() } },
                servers: withoutGoneKeys(turned.servers, left),
                checklistState: withoutGoneKeys(turned.checklistState, left),
                ...(turned.testResults
                  ? { testResults: withoutGoneKeys(turned.testResults, left) }
                  : {}),
                reordered: {},
              };
            });
            followGuests();
          },
          forgetServer: (node) =>
            setServers((all) => {
              const servers = { ...all };
              delete servers[String(node)];
              return servers;
            }),
          watchGuests: (ids, on) => {
            set((s) => ({ guests: s.guests.map((g) => (ids.includes(g.id) && g.ha !== on ? { ...g, ha: on } : g)) })); // prettier-ignore
            touchProject();
          },
          saveGuest: (guest, replaces) => {
            set((s) => ({
              guests: [
                ...s.guests.filter((g) => g.id !== guest.id && g.id !== replaces),
                withDiskKept(
                  guest,
                  s.guests.find((g) => g.id === (replaces ?? guest.id)),
                ),
              ].sort((a, b) => a.id - b.id),
              // It has another number now, and still belongs where it did.
              ...(replaces !== undefined && replaces !== guest.id && s.services
                ? { services: renumbered(s.services, replaces, guest.id) }
                : {}),
            }));
            touchProject();
            // Nobody gave a load yet: from the first guest on it is the sum of the guests.
            setConfig((c) => {
              const { compute } = c.cluster;
              return compute.loadFrom || compute.plannedVcpu || compute.plannedRamGb
                ? c
                : { ...c, cluster: { ...c.cluster, compute: { ...compute, loadFrom: 'guests' } } };
            });
          },
          removeGuest: (id) => {
            set((s) => ({
              guests: s.guests.filter((g) => g.id !== id),
              // What is on the servers stays part of its service, whatever the design says.
              ...(s.services && !readGuests(s.config, s.servers)?.guests.some((g) => g.id === id)
                ? { services: withoutGuest(s.services, id) }
                : {}),
            }));
            touchProject();
            const { config, servers } = get();
            const runs = readGuests(config, servers)?.guests.some((g) => g.id === id);
            // A job would go on naming one that is no longer here, down to the script.
            setConfig((c) => (runs ? c : withoutJobGuest(c, id)));
          },
          answerHeld: (what, name = '') => {
            const { held } = get();
            if (!held) return;
            set({ held: undefined });
            if (what === 'change') get().startChange(name, { fromEdits: true, named: 'edits' });
            if (what !== 'leave') setConfig(held.edit, what === 'runs', held.guests, true);
          },
          startChange: (name, { repair, fromEdits = false, then, named } = {}) =>
            set((s) =>
              s.change || s.preparing
                ? {}
                : {
                    change: {
                      name: name.trim(),
                      ...(named && { named }),
                      startedAt: now().toISOString(),
                      ...(signedInAs() && { by: signedInAs().slice(0, 80) }),
                      before: structuredClone(cephStays((fromEdits && s.asRuns) || s.config)),
                      // Whom HA watches today is what the servers do, not what was ticked a moment ago.
                      guests: structuredClone(haAsRead(s.guests, s.config, s.servers)),
                      ...(repair ? { repair, ...knownOf(s, repair, s.config) } : {}),
                      ...(then ? { then } : {}),
                      ...(!repair && onItsWay(s)),
                    },
                    ...(!repair && handedOn(s)),
                    config: sameCeph(s.config, cephStays((fromEdits && s.asRuns) || s.config)),
                    asRuns: undefined,
                  },
            ),
          startRepair: (name, repair) => {
            const s = get();
            // Two wait already: this repair has to end before the next.
            if (s.preparing || (s.change && !canWait(s.change))) return;
            const then = lastFinished(s.history)?.then;
            if (!s.change) return s.startChange(name, { repair, then });
            const waits = s.change;
            const at = now().toISOString();
            set((s) => {
              const { before } = waits;
              const config = { ...before, meta: { ...before.meta, updatedAt: at }, report: s.config.report }; // prettier-ignore
              const { guests } = guestsBack(s.guests, waits.guests);
              return {
                config,
                guests,
                checklistState: withoutChangeTicks(s.checklistState),
                change: {
                  name: name.trim(),
                  startedAt: at,
                  ...(signedInAs() && { by: signedInAs().slice(0, 80) }),
                  before: structuredClone(config),
                  guests: structuredClone(guests),
                  repair,
                  ...knownOf(s, repair, config),
                  ...(then ? { then } : {}),
                  paused: structuredClone(pausedOf(s, waits)),
                },
                asRuns: undefined,
              };
            });
            followGuests();
          },
          startRemoval: (name, node) => {
            const { change, config } = get();
            const { deployment, nodeCount } = config.cluster;
            if (
              change ||
              get().preparing ||
              deployment !== 'cluster' ||
              node < 1 ||
              node > nodeCount
            )
              return;
            set((s) => {
              const turned = inOrder(s, movedLast(nodeCount, node));
              return {
                ...turned,
                change: {
                  name: name.trim(),
                  startedAt: now().toISOString(),
                  ...(signedInAs() && { by: signedInAs().slice(0, 80) }),
                  before: structuredClone(turned.config),
                  guests: structuredClone(s.guests),
                  ...(node < nodeCount ? { moved: node } : {}),
                },
                asRuns: undefined,
              };
            });
            setConfig((c) =>
              withStoragesOfServers(
                { ...c, cluster: normalizeCluster(c.cluster, { nodeCount: nodeCount - 1 }) },
                c,
                nodeCount,
              ),
            );
            followGuests();
          },
          acceptEdits: () => set((s) => ({ asRuns: undefined, guests: haAsRead(s.guests, s.config, s.servers) })), // prettier-ignore
          undoEdits: () => {
            set((s) => ({
              guests: haAsRead(s.guests, s.config, s.servers),
              ...(s.asRuns && {
                config: { ...s.asRuns, report: s.config.report },
                asRuns: undefined,
              }),
            }));
            followGuests();
          },
          setWait: (waitUntil, waitFor) =>
            set((s) => {
              if (!s.change || s.preparing) return {};
              const change = { ...s.change };
              delete change.waitUntil;
              delete change.waitFor;
              return {
                change: {
                  ...change,
                  ...(waitUntil
                    ? { waitUntil, ...(waitFor.trim() && { waitFor: waitFor.trim() }) }
                    : {}),
                },
              };
            }),
          prepareChange: (name, by = '') => {
            get().leavePrepared();
            const main = pickProjectData(get());
            if (main.asRuns || (main.prepared?.length ?? 0) >= MAX_PREPARED) return null;
            const at = now().toISOString();
            const id = `p${Date.parse(at).toString(36)}${(main.prepared?.length ?? 0).toString(36)}`;
            const config = structuredClone(main.config);
            const prepared = [...(main.prepared ?? []), { id, name: name.trim(), at, by, base: config, config }]; // prettier-ignore
            set({ ...shownWith({ ...main, prepared }, id)! });
            return id;
          },
          openPrepared: (id) => {
            get().leavePrepared();
            const main = pickProjectData(get());
            const p = main.prepared?.find((x) => x.id === id);
            if (!p) return false;
            const { config, clashes, moved } = fitOf(p, main.config);
            // Somebody has to say first which of two values counts.
            if (!config || clashes.length > 0) return false;
            const own = moved ? { ...p, base: structuredClone(main.config), config } : p;
            const prepared = main.prepared!.map((x) => (x.id === id ? own : x));
            set({ ...shownWith({ ...main, prepared }, id)! });
            return get().preparing?.id === id;
          },
          leavePrepared: () => {
            if (!get().preparing) return;
            const main = pickProjectData(get());
            set({ change: undefined, asRuns: undefined, history: undefined, preparing: undefined, ...main }); // prettier-ignore
            followGuests();
          },
          settlePrepared: (id, config) =>
            set((s) =>
              s.preparing
                ? {}
                : {
                    prepared: s.prepared?.map((p) =>
                      p.id === id ? { ...p, base: structuredClone(s.config), config } : p,
                    ),
                    config: {
                      ...s.config,
                      meta: { ...s.config.meta, updatedAt: now().toISOString() },
                    },
                  },
            ),
          nameChange: (name, follows = false) =>
            set((s) =>
              s.change && !s.preparing && name.trim()
                ? {
                    change: {
                      ...(follows ? s.change : omit(s.change, 'named')),
                      name: name.trim().slice(0, 80),
                    },
                  }
                : {},
            ),
          namePrepared: (id, name) =>
            set((s) => ({
              prepared: s.prepared?.map((p) => (p.id === id ? { ...p, name: name.trim() } : p)),
              ...(s.preparing?.id === id && s.change
                ? { change: { ...s.change, name: name.trim() } }
                : {}),
            })),
          removePrepared: (id) => {
            if (get().preparing?.id === id) get().leavePrepared();
            set((s) => {
              const prepared = s.prepared?.filter((p) => p.id !== id);
              return { prepared: prepared?.length ? prepared : undefined };
            });
          },
          startPrepared: (id) => {
            get().leavePrepared();
            const { prepared, config, change, asRuns, startChange } = get();
            const p = prepared?.find((x) => x.id === id);
            if (!p || change || asRuns) return false;
            const fit = fitOf(p, config);
            if (!fit.config || fit.clashes.length > 0) return false;
            startChange(p.name);
            set((s) => ({
              config: sameCeph(
                { ...fit.config!, meta: { ...fit.config!.meta, updatedAt: now().toISOString() } },
                s.change!.before,
              ),
              change: { ...s.change!, prepared: { id: p.id, at: p.at, by: p.by } },
            }));
            get().removePrepared(id);
            followGuests();
            return true;
          },
          setSafetyMinutes: (minutes) =>
            set((s) =>
              s.change && Number.isInteger(minutes) && minutes >= 1 && minutes <= 60
                ? { change: { ...s.change, safetyMinutes: minutes } }
                : {},
            ),
          cancelChange: (steps = [], way) => {
            set((s) => {
              if (!s.change || s.preparing) return {};
              // The documents' settings are not part of the change.
              const { before } = s.change;
              const meta = { ...before.meta, updatedAt: now().toISOString() };
              const config = {
                ...before,
                meta,
                report: s.config.report,
                ...orderKept(before, s.config, s.change.sent),
              };
              const back = {
                ...asBefore({ ...pickProjectData(s), config }, s.change),
                guests: guestsBack(s.guests, s.change.guests).guests,
              };
              const done = doneSteps(s.checklistState);
              const disk = undoOf(s.change, done, s.servers);
              const undo = disk.length > 0 ? disk : (way?.undo ?? []).slice(0, 20).map((x) => x.slice(0, 300)); // prettier-ignore
              // What was done on the servers is not undone with it: that must not get lost.
              const history =
                // Also where nothing was done, if it was the change of somebody else: they look for it.
                tickedSteps(s.checklistState) > 0 ||
                isOfOther(s.change) ||
                // A read saw a disk leave, or come: no tick is needed to tell of it (round 31).
                'disks' in swapped(s.change, s.servers) ||
                // A disk can be out of Ceph without a tick: the next read then tells (round 30).
                s.change.repair?.kind === 'osd' ||
                s.change.sent !== undefined
                  ? {
                      history: [
                        ...(s.history ?? []),
                        { ...changeLog(s.change.repair ? config : s.config, s.change, meta.updatedAt, 0), left: done.length, ...swapped(s.change, s.servers), ...(s.change.osdsWere && { osdsWere: s.change.osdsWere }), ...(undo.length > 0 && { undo }), ...(way?.about.length && { about: way.about.slice(0, 50).map((x) => x.slice(0, 120)) }), ...(s.change.sent && { sent: s.change.sent }), ...(s.change.sent && s.change.sentFor && { sentFor: s.change.sentFor }), ...(signedInAs() && { by: signedInAs().slice(0, 80) }), ...(steps.length > 0 && { steps: steps.slice(0, 200).map((x) => x.slice(0, 200)) }) }, // prettier-ignore
                      ].slice(-MAX_HISTORY),
                    }
                  : {};
              // Nothing was done and the design is as before: the rescue file is as good as it was.
              const file = s.ready?.file;
              if (file && done.length === 0 && file >= before.meta.updatedAt)
                Object.assign(back, { ready: { ...s.ready, file: meta.updatedAt } });
              const goesOn = resumed(back, s.change, done, s.servers);
              if (goesOn) return { ...back, ...history, ...goesOn };
              // Prepared before it was started: so it is again, with what was edited since.
              const { prepared: was, name } = s.change;
              const others = (s.prepared ?? []).filter((p) => p.id !== was?.id);
              return {
                ...back,
                ...history,
                change: undefined,
                ...(was && others.length < MAX_PREPARED
                  ? { prepared: [...others, { ...was, name, base: structuredClone(back.config), config: s.config }] } // prettier-ignore
                  : {}),
              };
            });
            followGuests();
          },
          setHistoryNote: (index, note) =>
            set((s) => ({
              history: s.history?.map((h, i) =>
                i === index ? { ...h, note: note.slice(0, 2000) } : h,
              ),
            })),
          finishChange: (beforeName, open = 0, facts = [], undone = [], unseen = []) => {
            const s = get();
            if (!s.change || s.preparing) return null;
            const at = now().toISOString();
            const { config, ...rest } = asBefore(
              structuredClone({ ...pickProjectData(s), config: s.change.before }),
              s.change,
            );
            const kept = pickProjectData({
              ...s,
              change: undefined,
              asRuns: undefined,
              follows: undefined,
              rebuild: undefined,
              deployed: undefined,
              ranWith: undefined,
              ready: undefined,
              followsBackup: undefined,
              devices: undefined,
              backupServer: undefined,
              updateRound: undefined,
              leftRound: undefined,
              nicRound: undefined,
              prepared: undefined,
              preparing: undefined,
              restoreTests: undefined,
              moves: undefined,
              services: undefined,
            });
            const before: ProjectData = {
              ...structuredClone(kept),
              ...rest,
              config: {
                ...config,
                meta: {
                  ...config.meta,
                  name: beforeName.trim().slice(0, 80) || config.meta.name,
                  kept: { of: s.config.meta.name },
                  updatedAt: at,
                },
              },
            };
            // A server that left takes along what was noted for its number.
            const was = s.change.before.cluster;
            const { deployment, nodeCount } = s.config.cluster;
            const count = deployment === 'cluster' ? nodeCount : 1;
            const ticks = {
              ...withoutChangeTicks(s.checklistState),
              // What the change has set up is no open step of the deployment that ended before it.
              ...(s.deployed?.complete ? setUpSince(s.change.before, s.config, s.servers) : {}),
            };
            set({
              history: [
                ...(s.history ?? []),
                {
                  ...changeLog(s.config, s.change, at, open, facts, undone),
                  ...swapped(s.change, s.servers),
                  ...restOfOrder(s),
                  ...(unseen.length > 0 && { unseen: unseen.slice(0, 200).map((x) => x.slice(0, 200)) }), // prettier-ignore
                  // What was filed describes the cluster before it.
                  ...(s.recordSigned || isDone(s.checklistState, FILED)
                    ? { unfiled: true as const }
                    : {}),
                },
              ].slice(-MAX_HISTORY),
            });
            set(
              was.deployment === 'cluster' && was.nodeCount > count
                ? {
                    change: undefined,
                    config: withoutGoneServers(s.config),
                    servers: withoutGoneKeys(s.servers, count),
                    checklistState: withoutGoneKeys(ticks, count),
                  }
                : { change: undefined, checklistState: ticks },
            );
            // The read is from before the repair: what it says of that pool holds no more, and how it is
            // now is not known until the next one. Else a paper calls its next failure “known”.
            const repair = open === 0 ? s.change.repair : undefined;
            const f = repair && get().servers[String(repair.node)];
            const pool = repair?.kind === 'pool-disk' ? repair.pool : repair?.kind === 'boot-disk' ? 'rpool' : undefined; // prettier-ignore
            if (f?.zfs && pool && Date.parse(f.collectedAt) < Date.parse(s.change.startedAt))
              set((x) => ({ servers: { ...x.servers, [String(repair!.node)]: { ...f, zfs: f.zfs!.filter((z) => z.name !== pool) } } })); // prettier-ignore
            // The ports it needed are on the switches now: no later change has to buy them.
            if (get().config.network.switch.drawn)
              set(({ config: c }) => {
                const sw = { ...c.network.switch };
                delete sw.drawn;
                return { config: { ...c, network: { ...c.network, switch: sw } } };
              });
            // Put in with it, and empty before: whoever looks for a foreign one need not look at these.
            const fresh = repair && f ? (swapOf(s.change, f)?.in ?? []).map((d) => d.serial) : [];
            if (fresh.length > 0)
              set((x) => {
                const now1 = x.servers[String(repair!.node)]!;
                return { servers: { ...x.servers, [String(repair!.node)]: { ...now1, ours: [...new Set([...(now1.ours ?? []), ...fresh])].slice(-64) } } }; // prettier-ignore
              });
            const goesOn = resumed(get(), s.change, null, s.servers);
            if (goesOn) set(goesOn);
            followGuests();
            return before;
          },
          loadProject: (project) => {
            // A simulated failure names servers and links of the project it was made for.
            useFailure.getState().setScenario(null);
            opening = true;
            // The same project, saved by somebody else: what is being prepared here goes on.
            const { preparing, config } = get();
            // Two made from one file have the same day: where it is stored tells them apart.
            const again =
              preparing && shownAs === place.key && config.meta.createdAt === project.config.meta.createdAt // prettier-ignore
                ? shownWith(project, preparing.id)
                : null;
            set({
              change: undefined,
              asRuns: undefined,
              history: undefined,
              follows: undefined,
              rebuild: undefined,
              held: undefined,
              deployed: undefined,
              ranWith: undefined,
              ready: undefined,
              followsBackup: undefined,
              devices: undefined,
              backupServer: undefined,
              updateRound: undefined,
              leftRound: undefined,
              nicRound: undefined,
              prepared: undefined,
              preparing: undefined,
              restoreTests: undefined,
              moves: undefined,
              services: undefined,
              testResults: undefined,
              routinesDone: undefined,
              recordSigned: undefined,
              handover: undefined,
              approval: undefined,
              taskLog: undefined,
              ...project,
              ...(again ?? {}),
              restoreError: null,
              restoredFrom: null,
            });
            followGuests();
            opening = false;
            shownAs = place.key;
          },
          resetProject: (start, keep) => {
            useFailure.getState().setScenario(null);
            const at = now();
            const fresh = newProject(at, start);
            if (keep) {
              if (keep.free) fresh.config = withFreeStart(fresh.config, keep.free);
              // Somebody named it, so it is no empty one that another may take the place of.
              const updatedAt = new Date(at.getTime() + 1).toISOString();
              Object.assign(fresh.config.meta, { name: keep.name, updatedAt });
            }
            set({
              change: undefined,
              asRuns: undefined,
              history: undefined,
              follows: undefined,
              rebuild: undefined,
              held: undefined,
              deployed: undefined,
              ranWith: undefined,
              ready: undefined,
              followsBackup: undefined,
              devices: undefined,
              backupServer: undefined,
              updateRound: undefined,
              leftRound: undefined,
              nicRound: undefined,
              prepared: undefined,
              preparing: undefined,
              restoreTests: undefined,
              moves: undefined,
              services: undefined,
              testResults: undefined,
              routinesDone: undefined,
              recordSigned: undefined,
              handover: undefined,
              approval: undefined,
              taskLog: undefined,
              ...fresh,
              restoreError: null,
              restoredFrom: null,
            });
          },
          keepRecord: (record) =>
            set(
              (s) =>
              s.recordSigned || record.length > MAX_RECORD
                ? {}
                : { handover: { ...s.handover, kept: { text: record, madeAt: now().toISOString() } } }, // prettier-ignore
            ),
          setOpenPoint: (key, note) =>
            set((s) => {
              const points = { ...s.handover?.points };
              delete points[key];
              if (note) {
                const next = { ...{ who: '', until: null }, ...s.handover?.points?.[key], ...note };
                if (next.who.trim() || next.until || next.settled) points[key] = { ...next, who: next.who.slice(0, 80) }; // prettier-ignore
              }
              return { handover: { ...s.handover, points } };
            }),
          setRecordSigned: (day, record) =>
            set((s) =>
              day
                ? {
                    recordSigned: day,
                    handover: withSigned(s.handover, record, now().toISOString()),
                  }
                : // What is filed is the signed record: without it, that is open again too.
                  {
                    recordSigned: undefined,
                    // The next one that is signed is of that day.
                    handover: s.handover && omit(s.handover, 'kept'),
                    checklistState: { ...s.checklistState, [FILED]: false },
                  },
            ),
          approvePlan: (who) =>
            set((s) => ({
              config: { ...s.config, meta: { ...s.config.meta, updatedAt: now().toISOString() } },
              approval: who ? approvalNow(s, who, now().toISOString()) : undefined,
            })),
          setReady: (what, at) =>
            set((s) => {
              const ready = { ...s.ready, [what]: at ?? undefined };
              if (!at) delete ready[what];
              return { ready: Object.keys(ready).length > 0 ? ready : undefined };
            }),
          setFollows: (server) => set({ follows: server ?? undefined }),
          setFollowsBackup: (server) => set({ followsBackup: server ?? undefined }),
          setDevices: (devices) => set({ devices: devices.length > 0 ? devices : undefined }),
          setUpdateRound: (updateRound) => set({ updateRound }),
          giveUpRound: () => set((s) => ({ updateRound: undefined, leftRound: leftRoundOf(s) })),
          resumeLeft: (node) =>
            set((s) => {
              const part = leftPart(s, node);
              return part && !s.updateRound
                ? { leftRound: withoutLeft(s, node), updateRound: { ...part, part: 'check', since: now().toISOString() } } // prettier-ignore
                : {};
            }),
          forgetLeft: (node) => set((s) => ({ leftRound: withoutLeft(s, node) })),
          setNicRound: (nicRound) => set({ nicRound }),
          cardsRenamed: (node, renames) => {
            const { config, asRuns } = get();
            const next = withCardNames(config, node, renames);
            if (!ProjectConfigSchema.safeParse(next).success) return;
            next.meta.updatedAt = now().toISOString();
            set({
              config: next,
              ...(asRuns ? { asRuns: withCardNames(asRuns, node, renames) } : {}),
            });
          },
          setDeployed: (deployed) =>
            set((s) => {
              if (!deployed?.complete || s.config.meta.running) return { deployed };
              // They are there now, with Proxmox VE. Nothing of the design changes with that.
              const { config } = s;
              const meta = { ...config.meta, mode: 'existing' as const };
              const install = { ...config.install, done: true };
              // Cancelling a change that was open meanwhile must not take that back.
              const { change } = s;
              const before = change && {
                ...change.before,
                meta: { ...change.before.meta, mode: 'existing' as const },
                install: { ...change.before.install, done: true },
              };
              return {
                ...{ deployed, config: { ...config, meta, install }, ranWith: undefined },
                ...(change && before ? { change: { ...change, before } } : {}),
              };
            }),
          setRanWith: (ranWith) => set({ ranWith }),
          setRestoreTests: (restoreTests) =>
            set((s) => {
              const last = restoreTests?.done.at(-1);
              if (!last || restoreTests!.done.length <= (s.restoreTests?.done.length ?? 0)) return { restoreTests }; // prettier-ignore
              // The plan and the record ask for the same test: nobody enters it twice.
              const passed = last.result === 'ok';
              return {
                restoreTests,
                checklistState: { ...s.checklistState, [RESTORE_TEST]: passed },
                testResults: {
                  ...s.testResults,
                  [RESTORE_TEST]: { result: passed ? 'passed' : 'failed', note: last.name.slice(0, 1000), at: now().toISOString() }, // prettier-ignore
                },
              };
            }),
          setServices: (fn) => set((s) => ({ services: fn(s.services ?? []) })),
          // They are about the way here, not about how the cluster is built.
          setMoves: (fn, whole = false) => {
            set((s) => {
              const had = s.moves ?? [];
              const moves = fn(had);
              const migration = countMoves(s.config.migration, had.length, moves, whole);
              const { compute } = s.config.cluster;
              // As with the first guest: nobody gave a load yet, so it is their sum.
              const follow = !compute.loadFrom && !compute.plannedVcpu && !compute.plannedRamGb;
              const cluster = follow
                ? { ...s.config.cluster, compute: { ...compute, loadFrom: 'guests' as const } }
                : s.config.cluster;
              const meta = { ...s.config.meta, updatedAt: now().toISOString() };
              const config = { ...s.config, meta, migration, cluster };
              const ticks = moveTicks(moves);
              return {
                moves,
                config: withGuestLoad(config, s.guests, s.servers, moves),
                // The tasks of the move say what the list says, and go with it.
                ...((ticks ?? moveTicks(had)) && {
                  checklistState: {
                    ...omit(s.checklistState, ...Object.keys(ticks ?? moveTicks(had)!)),
                    ...(ticks && Object.fromEntries(Object.entries(ticks).filter(([, on]) => on))),
                  },
                }),
              };
            });
            // The design, how the cluster runs beside it, and the state before an open change: all of them.
            followGuests();
          },
          storeBackupServer: (backupServer) => set({ backupServer }),
          takeServerSettings: (settings) => setConfig((c) => withServerSettings(c, settings), true),
          dismissRestoreError: () => set({ restoreError: null, restoredFrom: null }),
        };
      },
      {
        name: STORAGE_KEY,
        version: SCHEMA_VERSION,
        storage: createJSONStorage(() => careful(backend(), saving, place)),
        partialize: pickProjectData,
        migrate: (persisted, version) => {
          try {
            return migrateProjectData(persisted, version) as ProjectData;
          } catch (e) {
            // Hand the failure to `merge` so it can back up the data and report it.
            return {
              [MIGRATION_FAILED]: (e as Error).message,
              raw: persisted,
            } as unknown as ProjectData;
          }
        },
        // Validate what comes out of storage: corrupt, hand-edited or newer-version data must
        // never crash the app. Unrestorable data is copied to a backup key before defaults are
        // used, because the next state change would otherwise overwrite it.
        merge: (persisted, current) => {
          // zustand also calls merge on a first visit, with nothing stored.
          if (persisted === undefined || persisted === null) return current;
          const failed = isRecord(persisted) && MIGRATION_FAILED in persisted;
          const result = failed ? null : ProjectDataSchema.safeParse(persisted);
          if (result?.success) {
            // What another tab saved; a prepared change that is shown here stays so.
            const id = current.preparing?.id;
            const shown = id ? shownWith(result.data, id) : null;
            // What the stored one does not have, such as a change that was finished in another tab, is
            // gone here as well: nothing of the one that was open stays.
            return { ...current, ...NOTHING_OPEN, preparing: undefined, ...(shown ?? result.data) };
          }

          const reason = failed
            ? String((persisted as Record<string, unknown>)[MIGRATION_FAILED])
            : formatIssues(result!.error, 3).join('; ');
          try {
            const raw = failed ? (persisted as Record<string, unknown>).raw : persisted;
            backend().setItem(BACKUP_KEY, typeof raw === 'string' ? raw : JSON.stringify(raw));
          } catch {
            // Storage full or unavailable: nothing more we can do.
          }
          return {
            ...current,
            restoreError: reason,
          };
        },
      },
    ),
  );
  return Object.assign(store, { saving, guard, place });
}

/** Whether the browser took the last save. */
function savingState() {
  let failed = false;
  const listeners = new Set<() => void>();
  return {
    failed: () => failed,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    note(next: boolean) {
      if (failed === next) return;
      failed = next;
      listeners.forEach((l) => l());
    },
  };
}

/**
 * The browser's storage without its two traps: a full one would throw in the middle of an edit,
 * and text that is cut off would be taken for no project at all.
 */
function careful(
  storage: StateStorage,
  saving: ReturnType<typeof savingState>,
  place: Place,
): StateStorage {
  return {
    getItem: (key) => {
      const kept = storage.getItem(place.key ?? key);
      if (typeof kept !== 'string') return kept;
      const raw = place.key ? asState(kept) : kept;
      try {
        JSON.parse(raw);
        return raw;
      } catch (e) {
        const state = { [MIGRATION_FAILED]: `Not valid JSON: ${(e as Error).message}`, raw };
        return JSON.stringify({ state, version: SCHEMA_VERSION });
      }
    },
    setItem: (key, value) => {
      if (place.closed) return;
      try {
        const at = place.key ?? key;
        const text = place.key ? asFile(value) : value;
        // Nothing new: the other tabs need not look.
        if (storage.getItem(at) !== text) storage.setItem(at, text);
        saving.note(false);
      } catch {
        saving.note(true);
      }
    },
    removeItem: (key) => storage.removeItem(place.key ?? key),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/** The storage of this tab alone; missing where there is no browser. */
export const tabStorage = (): Storage | undefined => {
  try {
    return typeof sessionStorage === 'undefined' ? undefined : sessionStorage;
  } catch {
    return undefined;
  }
};
const started = typeof localStorage === 'undefined' ? null : startPlace(localStorage, tabStorage());
export const projectStore = createProjectStore(undefined, undefined, {
  key: started && projectKey(started),
});
export type ProjectStore = typeof projectStore;

/** React hook: `useProject((s) => s.config.cluster)`. */
export function useProject<T>(selector: (state: ProjectState) => T): T {
  return useStore(projectStore, selector);
}

/** React hook: the browser does not take the changes any more (its storage is full). */
export const useSaveFailed = (): boolean =>
  useSyncExternalStore(projectStore.saving.subscribe, projectStore.saving.failed);
