// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { KeptText } from '../ui/KeptText.tsx';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useAccess } from '../../store/access.ts';
import { customerOfProject } from '../../lib/paperCustomer.ts';
import type { BomLine } from '../../engine/billOfMaterials.ts';
import type { Locale } from '../../i18n/types.ts';
import { LOCALES, LOCALE_LABEL, useLocale, useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { OrderDeliverySchema, ReportSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { OrderDownloads } from './OrderDownloads.tsx';

const parseCustomer = zodParser(ReportSchema.shape.customer);
const parseCompany = zodParser(ReportSchema.shape.company);
const parseTo = zodParser(OrderDeliverySchema.shape.to.unwrap());
const parseContact = zodParser(OrderDeliverySchema.shape.contact.unwrap());

/** What the sales department needs beyond the list, and the files for it. */
export function OrderDocumentSection({
  lines,
  about,
  rest = false,
  sent = false,
}: {
  lines: (locale: Locale) => BomLine[];
  /** The change it is for; '' = the whole design. */
  about: string;
  /** Only what an order that is out lacks. */
  rest?: boolean;
  /** All of it is ordered: the files are for one's own papers. */
  sent?: boolean;
}) {
  const t = useT();
  const o = t.output.order;
  const ui = useLocale();
  const config = useProject((s) => s.config);
  const report = config.report;
  const delivery = config.order?.delivery ?? {};
  const updateReport = useProject((s) => s.updateReport);
  const set = useProject((s) => s.setOrderDelivery);
  const area = (key: 'address' | 'note', label: string, max: number) => (
    <Field label={label}>
      {(id) => (
        <KeptText
          id={id}
          rows={3}
          maxLength={max}
          value={delivery[key] ?? ''}
          onSave={(text) => set({ [key]: text.slice(0, max) })}
        />
      )}
    </Field>
  );
  const { activeId } = useLibraryIndex();
  const access = useAccess();
  return (
    <FormSection
      id="order-document"
      title={o.document}
      description={rest ? o.documentRest : sent ? o.documentSent : o.documentText}
    >
      <PanelRow bare note={o.sharedNote}>
        <Field label={o.orders}>
          {(id) => (
            <ValidatedInput
              id={id}
              value={report.customer}
              parse={parseCustomer}
              placeholder={customerOfProject(activeId, access)}
              onCommit={(customer) => updateReport({ customer })}
            />
          )}
        </Field>
        <Field label={t.output.docs.company}>
          {(id) => (
            <ValidatedInput
              id={id}
              value={report.company}
              parse={parseCompany}
              onCommit={(company) => updateReport({ company })}
            />
          )}
        </Field>
      </PanelRow>
      <PanelRow bare>
        <Field label={o.dealer}>
          {(id) => (
            <ValidatedInput
              id={id}
              value={delivery.to ?? ''}
              parse={parseTo}
              onCommit={(to) => set({ to })}
            />
          )}
        </Field>
        <Field label={o.contact} hint={o.contactHint}>
          {(id, hint) => (
            <ValidatedInput
              id={id}
              describedBy={hint}
              value={delivery.contact ?? ''}
              parse={parseContact}
              onCommit={(contact) => set({ contact })}
            />
          )}
        </Field>
        <Field label={o.deliverBy}>
          {(id) => (
            <input
              id={id}
              type="date"
              value={delivery.date ?? ''}
              onChange={(e) => {
                // Half a date typed in is none yet.
                if (OrderDeliverySchema.shape.date.safeParse(e.target.value || undefined).success)
                  set({ date: e.target.value });
              }}
              className={`${inputClass} w-44!`}
            />
          )}
        </Field>
        {area('address', o.address, 500)}
        {area('note', o.note, 1000)}
      </PanelRow>
      <PanelRow bare cols={1}>
        <Segmented
          label={t.output.docs.language}
          value={report.language ?? ui}
          options={LOCALES.map((l) => ({ value: l, label: LOCALE_LABEL[l] }))}
          onChange={(language) => updateReport({ language })}
        />
      </PanelRow>
      <OrderDownloads lines={lines} about={about} rest={rest} />
    </FormSection>
  );
}
