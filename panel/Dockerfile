FROM node:24-alpine AS deps
WORKDIR /app/panel
COPY panel/package.json panel/package-lock.json ./
RUN npm ci

FROM node:24-alpine AS build
WORKDIR /app/panel
COPY --from=deps /app/panel/node_modules ./node_modules
COPY panel/ ./
RUN npm run build

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 INFLORA_ROOT=/app/repo
RUN apk add --no-cache su-exec && addgroup -g 1001 -S nodejs && adduser -S -u 1001 -G nodejs nextjs
COPY --from=build --chown=nextjs:nodejs /app/panel/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/panel/.next/static ./.next/static
RUN mkdir -p /app/repo && chown nextjs:nodejs /app/repo
COPY panel/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 CMD wget -qO- http://127.0.0.1:3000/api/health >/dev/null 2>&1 || exit 1
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "server.js"]
