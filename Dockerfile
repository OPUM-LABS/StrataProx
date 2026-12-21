# The self-hosted edition (service/README.md).
FROM node:24-trixie-slim AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build:service

FROM node:24-trixie-slim
# Proxmox's tool builds the installer ISO (v2.0 item 6); it exists only for 64-bit Intel/AMD.
# Its repository gets a low priority, so it never replaces a package of Debian.
ARG PROXMOX_KEY_SHA256=136673be77aba35dcce385b28737689ad64fd785a797e57897589aed08db6e45
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl openssh-client ca-certificates curl \
  && if [ "$(dpkg --print-architecture)" = amd64 ]; then \
    k=/usr/share/keyrings/proxmox-archive-keyring-trixie.gpg \
    && curl -fsSL -o "$k" https://enterprise.proxmox.com/debian/proxmox-archive-keyring-trixie.gpg \
    && echo "$PROXMOX_KEY_SHA256  $k" | sha256sum -c --quiet \
    && echo "deb [arch=amd64 signed-by=$k] http://download.proxmox.com/debian/pve trixie pve-no-subscription" \
      > /etc/apt/sources.list.d/proxmox-iso-tool.list \
    && printf 'Package: *\nPin: origin download.proxmox.com\nPin-Priority: 100\n' \
      > /etc/apt/preferences.d/proxmox-iso-tool \
    && apt-get update \
    && apt-get install -y --no-install-recommends proxmox-auto-install-assistant xorriso; \
  fi \
  && apt-get purge -y curl && apt-get autoremove -y \
  && rm -rf /var/lib/apt/lists/* \
  && install -d -o node -g node -m 0700 /data /isos
WORKDIR /opt/strataprox
COPY --from=build /src/dist ./app
COPY --from=build /src/dist-service/strataprox.mjs /src/LICENSE ./
ENV STRATAPROX_DATA=/data STRATAPROX_ISOS=/isos NODE_ENV=production
USER node
VOLUME /data /isos
EXPOSE 8443
ENTRYPOINT ["node", "/opt/strataprox/strataprox.mjs"]
CMD ["serve"]
