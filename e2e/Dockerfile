# Browser tests: Playwright's image has Chromium and its system libraries.
# The tag must match the @playwright/test version in e2e/package.json.
FROM mcr.microsoft.com/playwright:v1.63.0-noble

WORKDIR /app
COPY backend/package.json backend/package-lock.json backend/
COPY frontend/package.json frontend/package-lock.json frontend/
COPY e2e/package.json e2e/package-lock.json e2e/
RUN npm ci --prefix backend && npm ci --prefix frontend && npm ci --prefix e2e

COPY backend backend
COPY frontend frontend
COPY e2e e2e
# backend/src/migrate.js reads migrations from ../../netlify/database/migrations
COPY netlify/database/migrations netlify/database/migrations

WORKDIR /app/e2e
CMD ["npx", "playwright", "test"]
