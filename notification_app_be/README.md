# Backend App (`notification_app_be/`)

Runs a small HTTP server that exposes API endpoints (so you can capture Postman/Insomnia screenshots against *your app*, not the test server).

## Start

- `npm run server`

Default: `http://localhost:3000`

## Endpoints

- `GET /health`
- `GET /v1/vehicle-scheduler/schedule`
- `GET /v1/notifications/priority?top=10`

