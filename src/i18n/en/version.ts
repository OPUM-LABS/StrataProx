// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** The section “Version of StrataProx” in the settings (service/updates.ts). */
export const version = {
  title: 'Version of StrataProx',
  text: 'Which one runs here, and whether there is a newer one.',
  runs: 'Runs here',
  madeOn: (id: string, day: string) => `${id}, made on ${day}`,
  noName: 'This build does not know its version.',
  standing: {
    newest: 'This is the newest version.',
    older: (n: number) => (n === 1 ? '1 newer version' : `${n} newer versions`),
    own: 'A build of your own, from a changed copy. Only what came after its origin can be told.',
    ownNewer: (n: number) => `Published since its origin: ${n}`,
    unlisted: 'Not among the last 500 published versions: much older, or a build of your own.',
    unknown: 'Nobody has looked yet whether there is a newer one.',
  },
  checked: (at: string) => `Looked at ${at}`,
  failed: (why: string) =>
    `The list could not be fetched (${why}). StrataProx needs the internet for it. What stands here is from the last time it worked.`,
  look: 'Look now',
  looking: 'Looking …',
  daily: 'Look for a newer version once a day',
  dailyText:
    'StrataProx then fetches one public list from the page of the project on GitHub, and the bell says when there is something newer. Nothing about you, your servers or this StrataProx goes along; GitHub sees the internet address, as with every page. It never updates itself.',
  more: (n: number) => `and ${n} more`,
  how: 'How to update',
  howBackup: 'Make a backup of StrataProx first.',
  howDocker: 'On the computer with the container, in the folder with compose.yaml:',
  howDebian: 'In the Debian container, run the commands of the installation again:',
  howAfter: 'Projects, connections and the login stay. Everyone signs in again.',
};
