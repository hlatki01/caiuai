FROM node:24-alpine
WORKDIR /app
COPY package.json server.js provedores.js verificar-provedores.js ./
COPY dist/ ./dist/
COPY node_modules/nodemailer/ ./node_modules/nodemailer/
USER node
CMD ["node", "server.js"]
