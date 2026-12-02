# Load test: Node runs the API and sets up the scenario, k6 sends the traffic.
FROM grafana/k6:1.4.2 AS k6
FROM node:24-alpine

COPY --from=k6 /usr/bin/k6 /usr/bin/k6
WORKDIR /app
COPY backend/package.json backend/package-lock.json backend/
RUN npm ci --prefix backend

COPY backend backend
# backend/src/migrate.js reads migrations from ../../netlify/database/migrations
COPY netlify/database/migrations netlify/database/migrations
COPY loadtest loadtest

CMD ["sh", "loadtest/run.sh"]
