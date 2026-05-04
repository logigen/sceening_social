FROM node:20-bookworm-slim

WORKDIR /app

COPY backend/package.json ./package.json
COPY backend/package-lock.json ./package-lock.json

RUN npm ci --omit=dev

COPY backend/ ./

RUN mkdir -p /app/uploads /app/previews

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["npm", "start"]
