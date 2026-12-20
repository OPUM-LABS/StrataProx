# The self-hosted edition (service/README.md).
FROM node:24-trixie-slim AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build:service

FROM node:24-trixie-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl openssh-client \
  && rm -rf /var/lib/apt/lists/* \
  && install -d -o node -g node -m 0700 /data
WORKDIR /opt/strataprox
COPY --from=build /src/dist ./app
COPY --from=build /src/dist-service/strataprox.mjs /src/LICENSE ./
ENV STRATAPROX_DATA=/data NODE_ENV=production
USER node
VOLUME /data
EXPOSE 8443
ENTRYPOINT ["node", "/opt/strataprox/strataprox.mjs"]
CMD ["serve"]
