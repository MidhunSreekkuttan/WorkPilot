FROM node:26-trixie-slim

ENV NODE_ENV=development

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .

EXPOSE 3000

CMD ["node", "--watch", "src/server.js"]