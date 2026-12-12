# Development stage - for local hosting
FROM node:20-alpine
WORKDIR /app

# Install SSH client for server checks
RUN apk add --no-cache openssh-client python3 make g++

COPY package.json package-lock.json* ./
RUN npm ci

COPY . .

# Rebuild native modules for Alpine Linux
RUN npm rebuild better-sqlite3

RUN npm run build

# Optional SSH directory
RUN mkdir -p /root/.ssh && chmod 700 /root/.ssh

EXPOSE 3000
CMD ["npm", "start"]