# The self-hosted edition (service/README.md).
# The page and the service are the same for every processor, so they are built once.
FROM --platform=$BUILDPLATFORM node:24-trixie-slim AS build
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
  && apt-get install -y --no-install-recommends openssl openssh-client ca-certificates curl dnsmasq-base libcap2-bin \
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
  # For the DHCP server of the installer (service/docker-entrypoint.sh). It works only if the
  # container is allowed these rights. No program in the image can make anyone root.
  && cp /usr/bin/setpriv /usr/local/bin/strataprox-net \
  && setcap cap_net_bind_service,cap_net_admin,cap_net_raw+ep /usr/local/bin/strataprox-net \
  && find / -xdev -type f -perm /6000 -exec chmod a-s {} + \
  && apt-get purge -y curl libcap2-bin && apt-get autoremove -y \
  && rm -rf /var/lib/apt/lists/* \
  && install -d -o node -g node -m 0700 /data /isos /backups /files
WORKDIR /opt/strataprox
COPY --from=build /src/dist ./app
COPY --from=build /src/dist-service/strataprox.mjs /src/LICENSE /src/NOTICE.md ./
COPY --chmod=755 service/docker-entrypoint.sh /usr/local/bin/strataprox-start
# Which build this is; it stands in the first line of the log.
ARG VERSION=
ENV STRATAPROX_DATA=/data STRATAPROX_ISOS=/isos STRATAPROX_VERSION=$VERSION NODE_ENV=production
USER node
# /backups and /files are none of them: without compose.yaml's volumes, both go into /data, never
# into a nameless volume that goes with the container.
VOLUME /data /isos
EXPOSE 8443
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --start-interval=2s \
  CMD ["node", "/opt/strataprox/strataprox.mjs", "health"]
ENTRYPOINT ["strataprox-start"]
CMD ["serve"]
