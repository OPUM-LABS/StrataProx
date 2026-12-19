import { roleSubnet } from '../../engine/networkRenderer.ts';
import { backupHosts, backupSwitch } from '../../engine/switchFailure.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { hasCeph } from '../../model/extraStorage.ts';
import { NotificationsSchema, SecuritySchema } from '../../model/schema.ts';
import { Field } from '../ui/Field.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { useProject } from '../../store/projectStore.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { OutcomeTags } from '../ui/Outcomes.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { BackupPlanSection } from './BackupPlanSection.tsx';
import { MigrationSection } from './MigrationSection.tsx';
import { MonitoringSection } from './MonitoringSection.tsx';
import { PowerSection } from './PowerSection.tsx';
import { UplinkSwitches } from './UplinkSwitches.tsx';
import { useOutcomes } from './useOutcomes.ts';

const splitList = (s: string) => s.split(/[\s,;]+/).filter(Boolean);
const parseSources = zodParser(SecuritySchema.shape.adminSources, splitList);
const parseAdmins = zodParser(SecuritySchema.shape.admins, splitList);
const parseRealm = zodParser(SecuritySchema.shape.realm);
const parseSyslog = zodParser(SecuritySchema.shape.syslogServer);
const parseMailto = zodParser(NotificationsSchema.shape.mailto);

export function BackupStep() {
  const backup = useProject((s) => s.config.backup);
  const update = useProject((s) => s.updateBackup);
  const config = useProject((s) => s.config);
  // A second NIC on the other switch: needs two switches and a backup host on site.
  const canDualUplink =
    config.network.switch.redundantSwitches &&
    backupHosts(config).some((h) => h === 'veeam' || backup.pbsPlacement !== 'remote');
  const updateFeatures = useProject((s) => s.updateFeatures);
  const operations = useProject((s) => s.config.operations);
  const updateOperations = useProject((s) => s.updateOperations);
  const notifications = useProject((s) => s.config.notifications);
  const updateNotifications = useProject((s) => s.updateNotifications);
  const domain = useProject((s) => s.config.network.addressing.domain);
  const security = useProject((s) => s.config.security);
  const updateSecurity = useProject((s) => s.updateSecurity);
  const management = roleSubnet(useNetworkPlan(), 'management') ?? '';
  const usesPbs = backup.solution === 'pbs' || backup.solution === 'pbs+veeam';
  const t = useT();
  const b = t.wizard.backup;
  const g = t.wizard.guide;
  const { outcomes } = useOutcomes();
  const solutionLabel = t.common.labels.backupSolution;
  const every = t.output.view.every;

  return (
    <>
      <FormSection
        id="backup"
        title={g.titles.backup}
        question={g.questions.backup}
        terms={['pbs', 'offsite']}
      >
        <Segmented
          field="backup.solution"
          label={b.solution}
          hideLabel
          variant="cards"
          columns={2}
          value={backup.solution}
          onChange={(solution) => update({ solution })}
          options={[
            {
              value: 'pbs',
              label: solutionLabel.pbs,
              description: b.pbsDescription,
            },
            {
              value: 'veeam',
              label: solutionLabel.veeam,
              description: b.veeamDescription,
            },
            {
              value: 'pbs+veeam',
              label: solutionLabel['pbs+veeam'],
              description: b.pbsVeeamDescription,
            },
            {
              value: 'none',
              label: b.noneLabel,
              description: b.noneDescription,
            },
          ]}
        />

        <SubPanel
          title={backup.solution === 'none' ? b.noneLabel : solutionLabel[backup.solution]}
          meta={<OutcomeTags items={outcomes.backup} />}
        >
          {usesPbs && (
            <PanelRow cols={1}>
              <Segmented
                field="backup.pbsPlacement"
                label={b.placement}
                variant="cards"
                columns={3}
                value={backup.pbsPlacement}
                onChange={(pbsPlacement) => update({ pbsPlacement })}
                options={[
                  {
                    value: 'dedicated',
                    label: b.dedicatedLabel,
                    description: b.dedicatedDescription,
                  },
                  {
                    value: 'vm',
                    label: b.vmLabel,
                    description: b.vmDescription,
                  },
                  {
                    value: 'remote',
                    label: b.remoteLabel,
                    description: b.remoteDescription,
                  },
                ]}
              />
            </PanelRow>
          )}
          {canDualUplink && (
            <PanelRow cols={1}>
              <UplinkSwitches
                field="backup.dualUplink"
                label={b.dualUplinkLabel}
                hint={b.dualUplinkDescription}
                dual={backup.dualUplink}
                current={backupSwitch(config)}
                onChange={({ dual, pick }) => update({ dualUplink: dual, uplink: pick })}
              />
            </PanelRow>
          )}
          {backup.solution !== 'none' && (
            <PanelRow cols={1}>
              <Toggle
                field="backup.offsiteCopy"
                label={b.offsiteLabel}
                description={usesPbs ? b.offsitePbs : b.offsiteOther}
                checked={backup.offsiteCopy}
                onChange={(offsiteCopy) => update({ offsiteCopy })}
              />
            </PanelRow>
          )}
        </SubPanel>
      </FormSection>

      {usesPbs && <BackupPlanSection />}

      <FormSection id="operate" title={g.titles.operate} question={g.questions.operate}>
        <Segmented
          field="operations.updateEvery"
          label={b.updateEvery}
          hint={b.updateEveryHint}
          value={operations.updateEvery}
          onChange={(updateEvery) => updateOperations({ updateEvery })}
          options={(['week', 'month', 'quarter'] as const).map((v) => ({
            value: v,
            label: every[v],
          }))}
        />
        {backup.solution !== 'none' && (
          <Segmented
            field="operations.restoreTestEvery"
            label={b.restoreTestEvery}
            hint={b.restoreTestEveryHint}
            value={operations.restoreTestEvery}
            onChange={(restoreTestEvery) => updateOperations({ restoreTestEvery })}
            options={(['month', 'quarter', 'year'] as const).map((v) => ({
              value: v,
              label: every[v],
            }))}
          />
        )}
      </FormSection>

      <FormSection id="alerts" title={g.titles.alerts} question={g.questions.alerts}>
        <Segmented
          field="notifications.channel"
          label={b.channel}
          hideLabel
          variant="cards"
          columns={2}
          value={notifications.channel}
          onChange={(channel) => updateNotifications({ channel })}
          options={(['smtp', 'gotify', 'webhook', 'none'] as const).map((v) => ({
            value: v,
            label: b.channels[v].label,
            description: b.channels[v].description,
          }))}
        />
        {notifications.channel === 'smtp' && (
          <Field label={b.alertMailto} hint={b.alertMailtoHint} field="notifications.mailto">
            {(id, hint) => (
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={notifications.mailto}
                parse={parseMailto}
                onCommit={(mailto) => updateNotifications({ mailto })}
                placeholder={`admins@${domain}`}
                className="max-w-80"
                mono
              />
            )}
          </Field>
        )}
        {notifications.channel !== 'none' && (
          <Toggle
            field="notifications.updates"
            label={b.alertUpdates}
            description={b.alertUpdatesDescription}
            checked={notifications.updates}
            onChange={(updates) => updateNotifications({ updates })}
          />
        )}
      </FormSection>

      <MonitoringSection />
      <PowerSection />

      <FormSection id="admins" title={g.titles.admins} question={g.questions.admins}>
        <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
          <Field label={b.admins} hint={b.adminsHint} field="security.admins">
            {(id, hint) => (
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={security.admins}
                parse={parseAdmins}
                format={(v) => v.join(', ')}
                onCommit={(admins) => updateSecurity({ admins })}
                placeholder="alice, bob"
                mono
              />
            )}
          </Field>
          <Field label={b.realm} hint={b.realmHint} field="security.realm">
            {(id, hint) => (
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={security.realm}
                parse={parseRealm}
                onCommit={(realm) => updateSecurity({ realm })}
                placeholder="pve"
                mono
              />
            )}
          </Field>
        </div>
        <Field
          label={b.adminSources}
          hint={b.adminSourcesHint(management)}
          field="security.adminSources"
        >
          {(id, hint) => (
            <ValidatedInput
              id={id}
              describedBy={hint}
              value={security.adminSources}
              parse={parseSources}
              format={(v) => v.join(', ')}
              onCommit={(adminSources) => updateSecurity({ adminSources })}
              placeholder={management}
              mono
            />
          )}
        </Field>
      </FormSection>

      <FormSection id="security" title={g.titles.security} question={g.questions.security}>
        <Toggle
          field="security.sshKeysOnly"
          label={b.sshLabel}
          description={b.sshDescription}
          checked={security.sshKeysOnly}
          onChange={(sshKeysOnly) => updateSecurity({ sshKeysOnly })}
        />
        {hasCeph(config) ? (
          <Toggle
            field="security.osdEncryption"
            label={b.osdEncryptLabel}
            description={b.osdEncryptDescription}
            checked={security.osdEncryption}
            onChange={(osdEncryption) => updateSecurity({ osdEncryption })}
          />
        ) : (
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {config.storage.primary === 'zfs-replication'
              ? b.diskEncryptionZfs
              : config.storage.primary === 'local'
                ? b.diskEncryptionLocal
                : b.diskEncryptionShared}
          </p>
        )}
        <Segmented
          field="security.certificate"
          label={b.certificate}
          variant="cards"
          columns={3}
          value={security.certificate}
          onChange={(certificate) => updateSecurity({ certificate })}
          options={(['self-signed', 'acme', 'custom'] as const).map((v) => ({
            value: v,
            label: b.certificates[v].label,
            description: b.certificates[v].description,
          }))}
        />
        <Field label={b.syslog} hint={b.syslogHint} field="security.syslogServer">
          {(id, hint) => (
            <ValidatedInput
              id={id}
              describedBy={hint}
              value={security.syslogServer}
              parse={parseSyslog}
              onCommit={(syslogServer) => updateSecurity({ syslogServer })}
              className="max-w-80"
              mono
            />
          )}
        </Field>
      </FormSection>

      <MigrationSection />

      <FormSection id="features" title={b.featuresTitle}>
        <Toggle
          field="backup.features.gpuPassthrough"
          label={b.gpuLabel}
          description={b.gpuDescription}
          checked={backup.features.gpuPassthrough}
          onChange={(gpuPassthrough) => updateFeatures({ gpuPassthrough })}
        />
        <Toggle
          field="backup.features.nestedVirt"
          label={b.nestedLabel}
          description={b.nestedDescription}
          checked={backup.features.nestedVirt}
          onChange={(nestedVirt) => updateFeatures({ nestedVirt })}
        />
        <Toggle
          field="backup.features.vlanAwareBridges"
          label={b.vlanAwareLabel}
          description={b.vlanAwareDescription}
          checked={backup.features.vlanAwareBridges}
          onChange={(vlanAwareBridges) => updateFeatures({ vlanAwareBridges })}
        />
      </FormSection>
    </>
  );
}
