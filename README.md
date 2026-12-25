# AI CI/CD Failure Prediction

FastAPI and React dashboard for estimating CI/CD failure risk with an XGBoost model and SHAP explanations.

## Run locally

Start the backend from the repository root:

```powershell
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8001
```

In another terminal, start the dashboard:

```powershell
cd dashboard
npm install
npm run dev
```

Open the Vite URL (normally `http://localhost:5173`). The dashboard API client currently uses `http://127.0.0.1:8001/api/v1`.

## Predict a repository

Use **Predict a GitHub repository** at the top of the dashboard and enter a repository URL such as `https://github.com/owner/repository`. The backend collects the default branch’s latest commit changes, up to 100 recent commits, and up to 100 GitHub Actions runs, then saves the prediction to the local SQLite history. The selected repository becomes the dashboard-wide filter and is remembered in that browser; choose **Show all repositories** to clear the filter.

The repository must be publicly accessible unless the backend has a GitHub token configured. To raise GitHub’s API rate limit or allow private repository access, copy `.env.example` to `.env`, set `GITHUB_TOKEN`, and restart FastAPI. The backend reads the ignored `.env` file at startup; the token is never sent to the browser. Use a fine-grained token with read-only **Contents** and **Actions** access for the repositories you want to analyze. You can also set `GITHUB_TOKEN` directly in the backend process environment.

Choose **Sync & evaluate** to import up to 100 completed default-branch workflow runs. The sync stores actual success/failure labels with point-in-time commit, workflow-history, duration, and dependency features. Commit details are fetched for up to 45 unique commits per sync to limit GitHub API usage. The dashboard reports current-model metrics on collected runs and, when the sample and both classes are sufficient, trains a candidate on the earliest 80% and evaluates it on the latest 20%. The candidate is only evaluated; it does not replace the current model.

GitHub repository metadata does not provide test counts, so `test_count` and `test_failures` are currently zero for URL-based predictions. Repositories without Actions history also have no historical workflow signal. These inputs may affect prediction quality.

## API

- `POST /api/v1/predict` accepts manually supplied pipeline features.
- `POST /api/v1/predict/repository` accepts `{ "repository_url": "https://github.com/owner/repository" }`.
- `POST /api/v1/repositories/sync` imports completed workflow outcomes and returns real-run evaluation metrics.
- `GET /api/v1/pipelines`, `GET /api/v1/analytics`, and `GET /api/v1/analytics/shap` provide saved history and summaries.
