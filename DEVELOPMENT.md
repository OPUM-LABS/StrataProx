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

## Project layout

```
src/
  model/       schema, defaults, migrations
  store/       Zustand store with persistence
  engine/      rules, network, scripts, documents
  components/  pages and UI kit
  i18n/        typed English and German texts (src/i18n/README.md)
service/       the self-hosted edition: login, HTTPS, installer (service/README.md)
tests/         Vitest; the scripts run in pretend servers
docs/images/   the pictures of the README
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
