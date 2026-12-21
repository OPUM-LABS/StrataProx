import { roleSubnet } from '../../engine/networkRenderer.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { hasCeph } from '../../model/extraStorage.ts';
import { NotificationsSchema, SecuritySchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { MonitoringSection } from './MonitoringSection.tsx';
import { PowerSection } from './PowerSection.tsx';
import { RoomsSection } from './RoomsSection.tsx';

const splitList = (s: string) => s.split(/[\s,;]+/).filter(Boolean);
const parseSources = zodParser(SecuritySchema.shape.adminSources, splitList);
const parseAdmins = zodParser(SecuritySchema.shape.admins, splitList);
const parseRealm = zodParser(SecuritySchema.shape.realm);
const parseSyslog = zodParser(SecuritySchema.shape.syslogServer);
const parseMailto = zodParser(NotificationsSchema.shape.mailto);

/** Who looks after it and how, and where it all stands: the last step, as it needs the others. */
export function OperationsStep() {
  const config = useProject((s) => s.config);
  const { backup, operations, notifications, security } = config;
  const updateOperations = useProject((s) => s.updateOperations);
  const updateNotifications = useProject((s) => s.updateNotifications);
  const domain = useProject((s) => s.config.network.addressing.domain);
  const updateSecurity = useProject((s) => s.updateSecurity);
  const management = roleSubnet(useNetworkPlan(), 'management') ?? '';
  const t = useT();
  const b = t.wizard.backup;
  const g = t.wizard.guide;
  const every = t.output.view.every;

  return (
    <>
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

      <RoomsSection />
      <PowerSection />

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

      <MonitoringSection />
    </>
  );
}
