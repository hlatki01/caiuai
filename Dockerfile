FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY server.js provedores.js verificar-provedores.js ./
COPY servidor/ ./servidor/
COPY migracoes/ ./migracoes/
COPY dist/ ./dist/
USER node
CMD ["node", "server.js"]
