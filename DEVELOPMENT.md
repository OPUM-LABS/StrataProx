# Development

React · TypeScript · Tailwind CSS v4 · Vite · Zustand · Zod · Vitest. Design and roadmap: [PLAN.md](PLAN.md).

## Run it

Requires Node.js 20.19+ or 22.12+ (current LTS recommended).

```bash
npm install        # install dependencies
npm run dev        # start dev server at http://localhost:5173
npm test           # run unit tests (Vitest)
npm run lint       # ESLint
npm run build      # type-check and build to dist/
npm run preview    # serve the production build locally
npm run package:service  # pack the self-hosted edition (service/README.md)
```

Every source file begins with its copyright and licence, as `src/App.tsx` does; a test names those without it.

## Project layout

```
src/
  model/       schema, defaults, migrations
  store/       Zustand store with persistence
  engine/      rules, network, scripts, documents
  components/  pages and UI kit
  lib/         addresses, rights, calls to the service
  i18n/        typed English and German texts (src/i18n/README.md)
service/       the self-hosted edition: login, HTTPS, installer (service/README.md)
tests/         Vitest; the scripts run in pretend servers
public/        the logo, made of src/lib/logo.ts
lab/           three virtual servers to try the scripts (lab/README.md)
docs/images/   the pictures of the README, and the one for links to the repository
```

## Publish it

The workflow in [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) lints, tests, builds
and publishes `dist/` on every push to `main`. Assets use relative paths (`base: './'`) and the app
uses hash-based navigation, so it works under `https://<user>.github.io/<repo>/` without 404s on reload.

1. **Push** this project to a GitHub repository (default branch `main`).
2. In the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. **Push to `main`** (or run the workflow manually under **Actions**). After it finishes, the site is
   live at `https://<user>.github.io/<repo>/`.

The same run then builds the self-hosted edition as a container image, starts it once, and publishes
it as `ghcr.io/<owner>/<repo>` with the tags `latest` and `sha-<commit>`; a pushed Git tag such as
`v1.0.0` adds `1.0.0` and `1.0`. A new package is private at first: open it under **Packages**, then
**Package settings → Change visibility → Public**. That cannot be taken back.

It also packs the self-hosted edition for a Debian container, installs it once in a fresh Debian 13
(`service/try-package.sh`), and puts it beside the page as `strataprox-service.tar.gz`.

## Issue a licence

A licence lets a company put its [own logo on the documents](service/docs/own-logo.md). It is a small file, signed with a private
key; the service carries only the public half and checks the file itself.

Once, on the computer of whoever issues them (with Node.js 22.18 or newer):

```bash
npm run licence -- setup
```

It makes the key in `~/.strataprox-licence/`, outside the project, and writes its public half to `service/licenceKeys.ts`. Commit that file
and build the package again: older packages take no licence of this key. **Keep a copy of the private key in a password manager.** Without
it no more licences can be issued, and whoever has it can issue them.

For each company:

```bash
npm run licence -- issue "Company Ltd" --months 12
```

The file to send lies in `~/.strataprox-licence/issued/`, and `issued.csv` beside it lists who has one until when. A licence cannot be
called back; it ends with its last day.
