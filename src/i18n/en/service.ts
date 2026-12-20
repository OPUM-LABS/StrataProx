/** English texts — namespace "service": the self-hosted edition, its login page and log. */
export const service = {
  signOut: 'Sign out',
  signedOut: {
    title: 'You are signed out',
    text: 'The login has expired or the service was restarted. Your projects are still in this browser.',
    again: 'Sign in again',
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
