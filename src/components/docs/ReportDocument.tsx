// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Fragment } from 'react';
import { creditOf, inkOf, type Logo } from '../../engine/report/brand.ts';
import type { Block, Report, Rich } from '../../engine/report/model.ts';
import { PhoneTable } from '../ui/PhoneTable.tsx';

interface ReportDocumentProps {
  report: Report;
  /** Level of the title: 1 when the document is the page (print), 2 in the preview. */
  top: 1 | 2;
  /** Prefix for the chapters' ids, for the chapter list. */
  anchor?: string;
  /** On a small window each chapter opens with a click: the whole document is endless there. */
  folds?: boolean;
}

const pngOf = (logo: Logo) => `data:image/png;base64,${logo.png}`;

/** A document on paper (`.report` in index.css): the preview and the PDF. */
export function ReportDocument({ report, top, anchor, folds = false }: ReportDocumentProps) {
  const H = ({ level, ...rest }: { level: number } & React.HTMLAttributes<HTMLElement>) => {
    const Tag = `h${Math.min(6, level + top)}` as 'h2';
    return <Tag data-level={level} {...rest} />;
  };
  const blocks = (list: Block[]) =>
    list.map((b, i) => <Fragment key={i}>{renderBlock(b, report, H)}</Fragment>);
  const f = report.footer;
  return (
    <article
      className="report"
      lang={report.locale}
      data-compact={report.level === 'emergency' || undefined}
      style={
        report.color
          ? ({
              '--report-accent': report.color,
              '--report-ink': inkOf(report.color) || undefined,
            } as React.CSSProperties)
          : undefined
      }
    >
      <header>
        {report.logo && (
          <img className="report-logo" src={pngOf(report.logo)} alt={report.company} />
        )}
        {H({ level: 0, children: report.title })}
        <p className="report-subtitle">{report.subtitle}</p>
        <dl>
          {report.facts.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </header>
      {report.intro.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
      {report.chapters.map((c) =>
        folds ? (
          <details key={c.id} id={anchor && `${anchor}-${c.id}`}>
            <summary>{H({ level: 1, children: c.title })}</summary>
            {blocks(c.blocks)}
          </details>
        ) : (
          <section key={c.id} id={anchor && `${anchor}-${c.id}`}>
            {H({ level: 1, children: c.title })}
            {blocks(c.blocks)}
          </section>
        ),
      )}
      <footer>
        {report.mark && <img className="report-mark" src={pngOf(report.mark)} alt="" />}
        {creditOf(f)}
        {f.disclaimer}
      </footer>
    </article>
  );
}

type Heading = (props: { level: number; children: React.ReactNode }) => React.JSX.Element;

function renderBlock(b: Block, report: Report, H: Heading): React.ReactNode {
  switch (b.kind) {
    case 'heading':
      return H({ level: b.level, children: b.text });
    case 'text':
      return <p>{inline(b.text)}</p>;
    case 'note':
      return <blockquote>{inline(b.text)}</blockquote>;
    case 'list': {
      const items = b.items.map((i, k) => <li key={k}>{inline(i)}</li>);
      return b.ordered ? <ol>{items}</ol> : <ul>{items}</ul>;
    }
    case 'table':
      return (
        <PhoneTable className="report-table" tabIndex={0}>
          <table data-small={b.small || undefined} data-even={b.even}>
            {b.head && (
              <thead>
                <tr>
                  {b.head.map((h, i) => (
                    <th key={i} scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>
              {b.rows.map((r, i) => (
                <tr key={i}>
                  {r.map((c, k) =>
                    !b.head && k === 0 ? (
                      <th key={k} scope="row">
                        {inline(c)}
                      </th>
                    ) : (
                      <td key={k}>{inline(c)}</td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </PhoneTable>
      );
    case 'code':
      return <pre>{b.text}</pre>;
    case 'diagram':
      return (
        <img
          src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(report.diagram)}`}
          alt={b.alt}
        />
      );
    case 'picture':
      return (
        <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(b.svg)}`} alt={b.alt} />
      );
    case 'step':
      return (
        <div className="report-step">
          <p>
            <span aria-hidden>{b.done ? '☑' : '☐'}</span> <strong>{b.title}</strong>
            {b.note && ` ${b.note}`}
            <br />
            {inline(b.detail)}
          </p>
          {b.blocks.map((x, i) => (
            <Fragment key={i}>{renderBlock(x, report, H)}</Fragment>
          ))}
        </div>
      );
  }
}

function inline(r: Rich): React.ReactNode {
  return r.map((s, i) => {
    let out: React.ReactNode = s.text;
    if (s.code) out = <code>{out}</code>;
    if (s.href?.startsWith('https://'))
      out = (
        <a href={s.href} target="_blank" rel="noopener noreferrer">
          {out}
        </a>
      );
    if (s.italic) out = <em>{out}</em>;
    if (s.bold) out = <strong>{out}</strong>;
    return <Fragment key={i}>{out}</Fragment>;
  });
}
