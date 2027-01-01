# Security

StrataProx signs in to servers and can change them, so holes in it matter. Thank you for looking.

## Report a hole

**Please do not open a public issue for it.** Use
[Security → Report a vulnerability](https://github.com/OPUM-LABS/StrataProx/security/advisories/new) instead: only
the people who look after StrataProx can read it there. You need a GitHub account.

If GitHub does not offer you that form, open an issue that says only that you have found something, without any detail, and
you get a private way to tell the rest.

What helps:

- the version, and whether it is the website, the container or the Debian package
- what somebody could do with it, and what they need for it, such as a login
- the steps to see it, best on a new installation

Leave out names, addresses, passwords and keys of your own network.

StrataProx is made in spare time. You get an answer as soon as possible, but there is no fixed time and no reward. When it is
fixed, the note of the change says so, with your name if you want.

## Which version gets fixes

Only the newest one. The website always is; for the self-hosted edition, see
[how to update](service/README.md).

## What counts

- getting in without a login, or seeing or doing more than the own rights allow
- a command on a server that the page did not show or that nobody started
- reading passwords, keys or projects that belong to somebody else
- a project, an import or a read that makes StrataProx run something it should not

These are known and meant to be so:

- An administrator of StrataProx can sign in to servers whose root password they know.
- StrataProx needs the password of the mail account and the tokens for messages at night, so they lie readable in its data
  folder. Whoever has the folder or its backup has them.
- The self-made certificate gives a warning in the browser until it is replaced.
- The website keeps projects in the browser, where everybody who uses that browser can read them.
- Your own StrataProx keeps a copy of the projects in the browser as long as somebody is signed in, so that no edit is lost
  without a connection. Signing out removes it, also after a login has run out; closing the page does not. An edit
  that was never sent stays until its owner signs in again.

A hole in Proxmox VE itself goes to [Proxmox](https://pve.proxmox.com/wiki/Security_Reporting).
