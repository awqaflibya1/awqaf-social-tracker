# صورة اللوحة نفسها (نفس كود Vercel)، تُبنى من جذر المشروع.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app ./
USER node
CMD ["npx", "next", "start", "-p", "3000"]
