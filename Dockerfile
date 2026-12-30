# Build stage: install everything and compile
FROM node:22-slim AS build
WORKDIR /usr/src/app
COPY package*.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build

# Runtime stage: production dependencies and compiled code only
FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /usr/src/app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY --from=build /usr/src/app/dist ./dist
USER node
EXPOSE 8080
CMD ["node", "./dist/index.js"]
