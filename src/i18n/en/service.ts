/** English texts — namespace "service": the self-hosted edition, its login page and log. */
export const service = {
  signOut: 'Sign out',
  signedOut: {
    title: 'You are signed out',
    text: 'The login has expired or the service was restarted. Your projects are still in this browser.',
    again: 'Sign in again',
  },
  reading: {
    title: 'Read over SSH',
    none: 'No server connected yet. In a cluster one server is enough: it reads the others too.',
    connect: 'Connect a server',
    cancel: 'Cancel',
    now: 'Read now',
    running: 'Reading …',
    use: 'Use the last read',
    remove: 'Remove',
    removeConfirm: (address: string) =>
      `Remove ${address} and its last read from the service? The key stays on the server until you run “bash /root/strataprox-reader.sh --remove” there.`,
    never: 'Not read yet',
    last: (at: string, name: string, servers: number) =>
      `${name}, ${servers} ${servers === 1 ? 'server' : 'servers'}, read ${at}`,
    someFailed: (n: number) =>
      `${n} ${n === 1 ? 'server' : 'servers'} of the cluster could not be read`,
    failedAt: (at: string) => `Attempt of ${at} failed:`,
    outdated:
      'The collector on this server is not the one of this version. Run the block under “Connect a server” there again.',
    step1: '1. Allow reading on the server',
    step1Text:
      'Copy the block into a root shell of the server, or download it and run it with bash. It installs the collector and a key that can start only the collector. The last line shows a fingerprint.',
    script: 'Allow reading',
    step2: '2. Connect',
    address: 'Name or address',
    addressHint: 'As the service reaches it; with :port if SSH does not use 22.',
    check: 'Check',
    checking: 'Checking …',
    compare: 'The server shows this fingerprint. Is it the same as in its shell?',
    same: 'It is the same, connect',
    kinds: {
      hostKey:
        'the server has another host key than the one you confirmed. If it was installed again, remove it here and connect it once more; otherwise someone may be in between.',
      denied: 'the server does not accept the key. Run the block under “Connect a server” there.',
      unreachable: 'no connection.',
      failed: 'the collector did not finish.',
      data: 'the answer is not a file of the collector.',
    },
    errors: {
      address: 'This is not a name or an IPv4 address.',
      noAnswer: 'No SSH server answers there.',
      known: 'This server is connected already.',
      notFound: 'The service does not know this server any more.',
      busy: 'This server is being read already.',
      input: 'The service does not accept this.',
      signedOut: 'You are signed out. Reload the page to sign in again.',
      offline: 'The service does not answer.',
    },
  },
  page: {
    login: 'Sign in',
    password: 'Password',
    code: 'Code from the authenticator app',
    setup: 'Set up the login',
    setupIntro:
      'This service has no login yet. The setup code is in its log, so only someone with access to the container can set it up.',
    setupCode: 'Setup code',
    newPassword: (min: number) => `New password (at least ${min} characters)`,
    repeat: 'Repeat the password',
    next: 'Next',
    second: 'Second factor',
    secondIntro:
      'Scan the code with an authenticator app, or type in the key. Then enter the code the app shows.',
    key: 'Key',
    qr: 'QR code for the authenticator app',
    finish: 'Finish',
    lost: 'Password or authenticator lost? Run “strataprox reset-login” in the container and set the login up again.',
  },
  errors: {
    login: 'Password or code is wrong, or the code was used already.',
    locked: (minutes: number) =>
      `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
    busy: 'Too many sign-ins at the same time. Try again in a moment.',
    setupCode: 'The setup code is wrong.',
    short: (min: number) => `The password needs at least ${min} characters.`,
    long: 'The password is too long.',
    different: 'The two passwords are different.',
    code: 'The code is wrong. Check that the clocks of the phone and the container are right.',
    expired: 'This took too long. Please start again.',
  },
};
