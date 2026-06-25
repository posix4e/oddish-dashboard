# Oddish Dashboard

Small browser dashboard for an Oddish API. It supports:

- Local Oddish at `http://127.0.0.1:8000`
- A Railway-hosted Oddish API configured with `ODDISH_RAILWAY_API_URL`
- Optional bearer token support for APIs that require `Authorization`

The app is static and has no frontend build step.

## Why This Exists

Oddish already has an official open-source frontend in `abundant-ai/oddish/frontend`.
That app is the full authenticated Next.js dashboard with Clerk, proxy routes, settings,
admin views, public shares, and dataset pages.

This repository is intentionally smaller: a dependency-free viewer for quick local or
Railway-hosted Oddish APIs when you only need health, experiments, tasks, and trials.

## Run Locally

```bash
npm start
```

Open `http://127.0.0.1:3000`.

If your Oddish API runs on another URL, paste it in the API URL field or use:

```bash
ODDISH_RAILWAY_API_URL=https://your-oddish-api.up.railway.app npm start
```

You can also open `index.html` directly, but `npm start` gives you dynamic `/config.js` support.

## Railway Dashboard Deployment

Deploy this repository to Railway as a Node service and set:

```bash
ODDISH_RAILWAY_API_URL=https://your-oddish-api.up.railway.app
ODDISH_DEFAULT_PROFILE=railway
```

The dashboard will expose a built-in Railway profile and default to it when configured.

This project does not deploy Oddish itself. It connects to an existing Oddish API, local or hosted.

## Useful Oddish Endpoints

- `/health`
- `/dashboard`
- `/tasks`
- `/tasks/{task_id}`
- `/tasks?experiment_id={experiment_id}`

The dashboard calls these endpoints from the browser, so the Oddish API must allow CORS from the dashboard origin.
