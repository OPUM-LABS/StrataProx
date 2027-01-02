// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Interval } from '../model/schema.ts';
import type { Routine } from './routines.ts';

/**
 * The tasks as a calendar file (iCalendar, RFC 5545) for Outlook, Google and others: one entry
 * for the whole day per task, repeated in its interval, with a reminder in the morning. It holds
 * titles and who is responsible, not the instructions or commands. Pure.
 */

const RULE: Record<Interval, string> = {
  day: 'FREQ=DAILY',
  week: 'FREQ=WEEKLY',
  twoWeeks: 'FREQ=WEEKLY;INTERVAL=2',
  month: 'FREQ=MONTHLY',
  quarter: 'FREQ=MONTHLY;INTERVAL=3',
  halfYear: 'FREQ=MONTHLY;INTERVAL=6',
  year: 'FREQ=MONTHLY;INTERVAL=12',
};

/** Without this, a calendar leaves out the months that have no 29th, 30th or 31st. */
const lastDays = (day: string): string => {
  const d = Number(day.slice(8));
  if (d <= 28) return '';
  const days = Array.from({ length: d - 27 }, (_, i) => 28 + i);
  return `;BYMONTHDAY=${days.join(',')};BYSETPOS=-1`;
};

const escape = (s: string) =>
  s
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/([,;])/g, '\\$1');

/** Lines longer than 75 bytes go on in the next one, which starts with a space. */
function fold(line: string): string {
  const encoder = new TextEncoder();
  const out: string[] = [];
  let part = '';
  let size = 0;
  for (const ch of line) {
    const bytes = encoder.encode(ch).length;
    if (size + bytes > 74) {
      out.push(part);
      part = '';
      size = 1;
    }
    part += ch;
    size += bytes;
  }
  return [...out, part].join('\r\n ');
}

const nextDay = (day: string) => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
};
const plain = (day: string) => day.replaceAll('-', '');

export function calendarFile(
  routines: readonly Routine[],
  {
    project,
    of,
    today,
    now,
    text,
  }: {
    project: string;
    /** Tells the tasks of this project from those of another one in the same calendar. */
    of: string;
    today: string;
    now: Date;
    text: (who: string) => string;
  },
): string {
  const stamp = `${now.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//StrataProx//Operation//EN'];
  for (const { step, every, due } of routines) {
    // What is late, or was never done, starts today.
    const start = due && due > today ? due : today;
    const rule = every && `${RULE[every]}${RULE[every].startsWith('FREQ=MONTHLY') ? lastDays(start) : ''}`; // prettier-ignore
    lines.push(
      'BEGIN:VEVENT',
      `UID:${step.key}-${of.replace(/[^A-Za-z0-9-]/g, '')}@strataprox`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${plain(start)}`,
      `DTEND;VALUE=DATE:${plain(nextDay(start))}`,
      ...(rule ? [`RRULE:${rule}`] : []),
      `SUMMARY:${escape(`${project}: ${step.title}`)}`,
      `DESCRIPTION:${escape(text(step.who ?? ''))}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escape(`${project}: ${step.title}`)}`,
      // Nine in the morning of the day.
      'TRIGGER:PT9H',
      'END:VALARM',
      'END:VEVENT',
    );
  }
  return [...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
