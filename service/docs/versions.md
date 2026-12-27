# Which version runs, and is there a newer one?

There are two things to keep up to date: StrataProx itself, and the small script it reads your servers with.

## StrataProx itself

Open **Settings → Version of StrataProx**. It says which version runs here.

- **Look now** asks once whether there is a newer one.
- **Look for a newer version once a day** does it by itself. The bell then says “A newer StrataProx is there”. It is off until an
  administrator switches it on.

StrataProx never updates itself. How to do it: [Docker](../DOCKER.md#update) or [Debian container](../DEBIAN.md#update).

**What goes out:** one request for a public list, `https://opum-labs.github.io/StrataProx/versions.json`. It is the same for
everybody, and nothing about you, your servers or your version goes along. GitHub sees the internet address it comes from, as with
every page. What is newer is worked out in your StrataProx.

**A package you built yourself** from a changed copy is called `…-changed`. StrataProx then only tells what was published since.

## The script on your servers

Under **Operation → Connections**, every connected server says what its last read told:

| It says                                         | What it means                                                                      |
| ----------------------------------------------- | ---------------------------------------------------------------------------------- |
| Script on the server: up to date                | Nothing to do.                                                                     |
| Script on the server: an update is there        | Reading works as before; the update brings something more. Open “Update it” there. |
| The collector on this server is not the one of… | Some of what it could tell is missing. Set it up again there.                      |
| Script on the server: not known until the next… | It was just set up. Read it once.                                                  |

Most versions of StrataProx do not change the script, so there is often nothing to do on the servers after an update.

StrataProx does not go by a number that somebody could forget to raise: the script tells its own fingerprint with every read, and
StrataProx compares it with the script it has itself.
