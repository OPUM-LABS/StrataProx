import { hasBackup } from '../../model/backupTargets.ts';
import { channelsOf, NOTIFY_CHANNELS, withChannels } from '../../engine/notifications.ts';
import { ChoiceCards } from '../ui/ChoiceCards.tsx';
import { roleSubnet } from '../../engine/networkRenderer.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { hasCeph } from '../../model/extraStorage.ts';
import { NotificationsSchema, SecuritySchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { hasService } from '../../lib/service.ts';
import { toHash } from '../../lib/hashNav.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';
import { lookAtStep } from '../../lib/lookAhead.ts';
import { MonitoringSection } from './MonitoringSection.tsx';

const splitList = (s: string) => s.split(/[\s,;]+/).filter(Boolean);
const parseSources = zodParser(SecuritySchema.shape.adminSources, splitList);
const parseAdmins = zodParser(SecuritySchema.shape.admins, splitList);
const parseRealm = zodParser(SecuritySchema.shape.realm);
const parseSyslog = zodParser(SecuritySchema.shape.syslogServer);
const parseMailServer = zodParser(NotificationsSchema.shape.smtpServer.unwrap(), (s: string) =>
  s.trim(),
);
// Proxmox VE adds its own path.
const parseGotify = zodParser(NotificationsSchema.shape.gotifyUrl.unwrap(), (s: string) =>
  s.trim().replace(/\/+$/, ''),
);
const parseMailto = zodParser(NotificationsSchema.shape.mailto);

/** Who looks after it and how: the last step, as it needs the others. */
export function OperationsStep() {
  const config = useProject((s) => s.config);
  const { operations, notifications, security } = config;
  const updateOperations = useProject((s) => s.updateOperations);
  const updateNotifications = useProject((s) => s.updateNotifications);
  const domain = useProject((s) => s.config.network.addressing.domain);
  const updateSecurity = useProject((s) => s.updateSecurity);
  const management = roleSubnet(useNetworkPlan(), 'management') ?? '';
  const t = useT();
  const b = t.wizard.backup;
  const g = t.wizard.guide;
  const every = t.output.view.every;
  const running = config.meta.running === true;
  const channels = channelsOf(config);

  return (
    <>
      <FormSection id="alerts" title={g.titles.alerts} question={g.questions.alerts}>
        <div data-field="notifications.channel" className="flex flex-col gap-2">
          <p className="text-sm text-slate-600 dark:text-slate-400">{b.channelHint}</p>
          {hasService && (
            <p className="text-sm">
              {t.service.mail.here}{' '}
              <a
                href={toHash({ view: 'access' })}
                className="font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
              >
                {t.service.mail.hereGo}
              </a>
            </p>
          )}
          {running && <p className="text-sm">{b.channelTest}</p>}
          <ChoiceCards
            label={b.channel}
            options={NOTIFY_CHANNELS.map((v) => ({
              value: v,
              label: b.channels[v].label,
              description: b.channels[v].description,
            }))}
            chosen={channels}
            onChange={(next) =>
              updateNotifications({ more: undefined, ...withChannels(notifications, next) })
            }
          />
          {channels.length === 0 && (
            <p className="text-sm text-slate-600 dark:text-slate-400">
              <span className="font-medium">{b.channels.none.label}:</span>{' '}
              {b.channels.none.description}
            </p>
          )}
        </div>
        {channels.includes('smtp') && (
          <PanelRow bare note={running ? '' : b.alertLogin}>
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
            <Field
              label={b.alertServer}
              hint={running ? '' : b.alertServerHint}
              field="notifications.smtpServer"
            >
              {(id, hint) => (
                <ValidatedInput
                  id={id}
                  {...(hint ? { describedBy: hint } : {})}
                  value={notifications.smtpServer}
                  parse={parseMailServer}
                  onCommit={(smtpServer) => updateNotifications({ smtpServer })}
                  placeholder={`mail.${domain}`}
                  className="max-w-80"
                  mono
                />
              )}
            </Field>
          </PanelRow>
        )}
        {channels.includes('gotify') && (
          <Field
            label={b.gotifyUrl}
            hint={running ? b.gotifyUrlRunning : b.gotifyUrlHint}
            field="notifications.gotifyUrl"
          >
            {(id, hint) => (
              <ValidatedInput
                id={id}
                {...(hint ? { describedBy: hint } : {})}
                value={notifications.gotifyUrl}
                parse={parseGotify}
                onCommit={(gotifyUrl) => updateNotifications({ gotifyUrl })}
                placeholder={`https://gotify.${domain}`}
                className="max-w-96"
                mono
              />
            )}
          </Field>
        )}
        {channels.includes('webhook') && (
          <Hint
            field="notifications.channel"
            text={b.webhookNote}
            {...(running ? {} : { step: 'alerts.target' })}
          />
        )}
        {channels.length > 0 && (
          <Toggle
            field="notifications.updates"
            label={b.alertUpdates}
            description={b.alertUpdatesDescription}
            checked={notifications.updates}
            onChange={(updates) => updateNotifications({ updates })}
          />
        )}
      </FormSection>

      <FormSection
        id="admins"
        title={g.titles.admins}
        question={g.questions.admins}
        terms={['realm']}
      >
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
        <Hint
          field="security.admins"
          text={
            security.realm !== 'pve'
              ? b.passwordsDirectory
              : running
                ? b.passwordsRunning
                : b.passwords
          }
          {...(running ? {} : { step: 'security.admins' })}
        />
        <Field
          label={b.adminSources}
          hint={b.adminSourcesHint(management)}
          always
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
        {hasBackup(config) && (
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

/** What is not entered here, and the step of the deployment plan where it is. */
function Hint({ text, step, field }: { text: string; step?: string; field: string }) {
  const t = useT();
  return (
    <p className="text-xs text-slate-600 dark:text-slate-400">
      {text}{' '}
      {step && (
        <button
          type="button"
          onClick={() => lookAtStep('cluster', step, { step: 'operations', field })}
          className="font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
        >
          {t.wizard.backup.showStep}
        </button>
      )}
    </p>
  );
}
