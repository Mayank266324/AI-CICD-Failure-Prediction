"""Collect public GitHub repository signals for a one-off prediction."""

from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import re
from urllib.error import HTTPError, URLError
from urllib.parse import unquote, urlparse
from urllib.request import Request, urlopen

from fastapi import HTTPException


GITHUB_API = "https://api.github.com"
DEPENDENCY_FILES = {
    "package.json",
    "package-lock.json",
    "yarn.lock",
    "pnpm-lock.yaml",
    "requirements.txt",
    "pyproject.toml",
    "poetry.lock",
    "pipfile",
    "pipfile.lock",
    "cargo.toml",
    "cargo.lock",
    "go.mod",
    "go.sum",
}


def _load_local_github_token():
    """Read only GITHUB_TOKEN from the ignored project .env file."""
    if os.getenv("GITHUB_TOKEN"):
        return

    env_path = Path(__file__).resolve().parents[2] / ".env"
    if not env_path.is_file():
        return

    try:
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if line.startswith("export "):
                line = line[7:].strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            if key.strip() != "GITHUB_TOKEN":
                continue
            value = value.strip()
            if len(value) >= 2 and value[0] == value[-1] and value[0] in {"'", '"'}:
                value = value[1:-1]
            if value:
                os.environ["GITHUB_TOKEN"] = value
            return
    except OSError:
        return


_load_local_github_token()


def parse_repository_url(repository_url: str) -> tuple[str, str]:
    value = repository_url.strip()
    if "://" not in value:
        value = f"https://{value}"

    parsed = urlparse(value)
    if parsed.scheme != "https" or parsed.hostname not in {"github.com", "www.github.com"}:
        raise HTTPException(400, "Enter an HTTPS GitHub repository URL.")
    if parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise HTTPException(400, "Enter a repository URL without credentials or query parameters.")

    parts = [unquote(part) for part in parsed.path.strip("/").split("/") if part]
    if len(parts) != 2:
        raise HTTPException(400, "Use a repository URL in the form https://github.com/owner/repository.")

    owner, repository = parts
    if repository.endswith(".git"):
        repository = repository[:-4]
    if not re.fullmatch(r"[A-Za-z0-9_.-]+", owner) or not re.fullmatch(r"[A-Za-z0-9_.-]+", repository):
        raise HTTPException(400, "The repository URL contains an invalid owner or repository name.")
    return owner, repository


def _github_get(path: str, params: dict | None = None):
    from urllib.parse import urlencode

    url = f"{GITHUB_API}{path}"
    if params:
        url = f"{url}?{urlencode(params)}"

    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "ci-cd-failure-prediction-dashboard",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    token = os.getenv("GITHUB_TOKEN")
    if token:
        headers["Authorization"] = f"Bearer {token}"

    try:
        with urlopen(Request(url, headers=headers), timeout=15) as response:
            return json.loads(response.read().decode("utf-8"))
    except HTTPError as error:
        if error.code == 404:
            raise HTTPException(404, "Repository not found or not publicly accessible.") from error
        if error.code in {403, 429}:
            try:
                error_body = json.loads(error.read().decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                error_body = {}
            github_message = str(error_body.get("message", ""))
            remaining = error.headers.get("X-RateLimit-Remaining", "")
            reset_value = error.headers.get("X-RateLimit-Reset", "")
            is_rate_limited = (
                error.code == 429
                or remaining == "0"
                or "rate limit" in github_message.lower()
            )
            if is_rate_limited:
                reset_note = ""
                if reset_value.isdigit():
                    reset_at = datetime.fromtimestamp(int(reset_value), timezone.utc)
                    reset_note = f" The current quota resets at {reset_at:%Y-%m-%d %H:%M UTC}."
                raise HTTPException(
                    429,
                    "GitHub API quota reached. Set GITHUB_TOKEN in the project .env file and restart the backend, or wait for the quota to reset."
                    + reset_note,
                ) from error
            raise HTTPException(
                403,
                "GitHub denied access. Check that GITHUB_TOKEN is valid and has read access to repository contents and Actions.",
            ) from error
        raise HTTPException(502, f"GitHub API returned HTTP {error.code}.") from error
    except (URLError, TimeoutError) as error:
        raise HTTPException(502, "Could not reach GitHub. Check the backend network connection and try again.") from error
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise HTTPException(502, "GitHub returned an unreadable response.") from error


def _parse_timestamp(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


def collect_repository_features(repository_url: str) -> dict:
    owner, name = parse_repository_url(repository_url)
    slug = f"{owner}/{name}"
    repo = _github_get(f"/repos/{slug}")
    slug = repo.get("full_name") or slug
    branch = repo.get("default_branch") or "main"
    since = datetime.now(timezone.utc) - timedelta(days=30)

    commits = _github_get(
        f"/repos/{slug}/commits",
        {"sha": branch, "per_page": 100},
    )
    if not isinstance(commits, list):
        raise HTTPException(502, "GitHub returned an unexpected commits response.")
    recent_commits = [
        commit for commit in commits
        if (commit_date := _parse_timestamp(
            (commit.get("commit", {}).get("author") or {}).get("date")
        )) and commit_date >= since
    ]

    files_changed = 0
    lines_added = 0
    lines_deleted = 0
    dependency_changes = 0
    commit_sha = commits[0].get("sha") if commits else None
    if commit_sha:
        latest_commit = _github_get(f"/repos/{slug}/commits/{commit_sha}")
        stats = latest_commit.get("stats") or {}
        files = latest_commit.get("files") or []
        files_changed = len(files)
        lines_added = int(stats.get("additions") or 0)
        lines_deleted = int(stats.get("deletions") or 0)
        dependency_changes = sum(
            1 for file in files
            if file.get("filename", "").rsplit("/", 1)[-1].lower() in DEPENDENCY_FILES
        )

    runs_response = _github_get(
        f"/repos/{slug}/actions/runs",
        {"branch": branch, "per_page": 100},
    )
    runs = runs_response.get("workflow_runs", []) if isinstance(runs_response, dict) else []
    completed_runs = [run for run in runs if run.get("status") == "completed"]
    failures = sum(
        1 for run in completed_runs
        if run.get("conclusion") in {"failure", "timed_out", "action_required"}
    )
    durations = []
    for run in completed_runs:
        start = _parse_timestamp(run.get("run_started_at"))
        end = _parse_timestamp(run.get("updated_at"))
        if start and end and end >= start:
            durations.append((end - start).total_seconds())

    previous_runs = len(completed_runs)
    return {
        "files_changed": files_changed,
        "lines_added": lines_added,
        "lines_deleted": lines_deleted,
        "previous_failures": failures,
        "previous_runs": max(previous_runs, 1),
        "historical_failure_rate": failures / previous_runs if previous_runs else 0.0,
        "test_count": 0,
        "test_failures": 0,
        "build_duration": sum(durations) / len(durations) if durations else 0.0,
        "dependency_changes": dependency_changes,
        "commit_frequency": round(len(recent_commits) / 30.0, 2),
        "repository": slug,
        "branch": branch,
        "commit_sha": commit_sha,
        "run_id": str(completed_runs[0]["id"]) if completed_runs else None,
    }


def collect_repository_training_examples(repository_url: str) -> dict:
    """Collect completed workflow outcomes with features known at run time."""
    owner, name = parse_repository_url(repository_url)
    slug = f"{owner}/{name}"
    repo = _github_get(f"/repos/{slug}")
    slug = repo.get("full_name") or slug
    branch = repo.get("default_branch") or "main"

    response = _github_get(
        f"/repos/{slug}/actions/runs",
        {"branch": branch, "status": "completed", "per_page": 100},
    )
    runs = response.get("workflow_runs", []) if isinstance(response, dict) else []
    if not isinstance(runs, list):
        raise HTTPException(502, "GitHub returned an unexpected workflow runs response.")

    labeled_runs = [
        run for run in runs
        if run.get("conclusion") in {"success", "failure", "timed_out", "startup_failure"}
    ]
    run_history = []
    for run in labeled_runs:
        created = (
            _parse_timestamp(run.get("created_at"))
            or _parse_timestamp(run.get("run_started_at"))
            or _parse_timestamp(run.get("updated_at"))
        )
        completed = _parse_timestamp(run.get("updated_at"))
        if created is not None:
            run_history.append({
                "github_run_id": str(run.get("id")),
                "run_created_at": created.astimezone(timezone.utc).replace(tzinfo=None),
                "run_completed_at": (
                    completed.astimezone(timezone.utc).replace(tzinfo=None)
                    if completed else None
                ),
                "conclusion": (
                    "failure"
                    if run.get("conclusion") in {"failure", "timed_out", "startup_failure"}
                    else "success"
                ),
            })

    commit_list = _github_get(
        f"/repos/{slug}/commits",
        {"sha": branch, "per_page": 100},
    )
    if not isinstance(commit_list, list):
        raise HTTPException(502, "GitHub returned an unexpected commits response.")

    commit_dates = [
        commit_date
        for commit in commit_list
        if (commit_date := _parse_timestamp(
            (commit.get("commit", {}).get("author") or {}).get("date")
        ))
    ]
    commit_details = {}
    skipped_missing_commit = 0
    for run in labeled_runs:
        sha = run.get("head_sha")
        if not sha:
            skipped_missing_commit += 1
            continue
        if sha in commit_details:
            continue
        if len(commit_details) >= 45:
            continue

        detail = _github_get(f"/repos/{slug}/commits/{sha}")
        stats = detail.get("stats") or {}
        files = detail.get("files") or []
        commit_details[sha] = {
            "files_changed": len(files),
            "lines_added": int(stats.get("additions") or 0),
            "lines_deleted": int(stats.get("deletions") or 0),
            "dependency_changes": sum(
                1 for file in files
                if file.get("filename", "").rsplit("/", 1)[-1].lower() in DEPENDENCY_FILES
            ),
        }

    parsed_runs = []
    for run in labeled_runs:
        run_created_at = (
            _parse_timestamp(run.get("created_at"))
            or _parse_timestamp(run.get("run_started_at"))
            or _parse_timestamp(run.get("updated_at"))
        )
        sha = run.get("head_sha")
        if run_created_at is None or sha not in commit_details:
            continue

        run_completed_at = _parse_timestamp(run.get("updated_at"))
        started_at = _parse_timestamp(run.get("run_started_at"))
        duration = (
            max((run_completed_at - started_at).total_seconds(), 0.0)
            if started_at and run_completed_at
            else 0.0
        )
        conclusion = run.get("conclusion")
        parsed_runs.append({
            "repository": slug,
            "github_run_id": str(run["id"]),
            "branch": run.get("head_branch") or branch,
            "commit_sha": sha,
            "workflow_name": run.get("name"),
            "run_created_at": run_created_at.astimezone(timezone.utc).replace(tzinfo=None),
            "run_completed_at": (
                run_completed_at.astimezone(timezone.utc).replace(tzinfo=None)
                if run_completed_at else None
            ),
            "conclusion": "failure" if conclusion in {"failure", "timed_out", "startup_failure"} else "success",
            "html_url": run.get("html_url"),
            "build_duration": duration,
            **commit_details[sha],
        })

    parsed_runs.sort(key=lambda item: (item["run_created_at"], item["github_run_id"]))
    examples = []
    for run in parsed_runs:
        prior_completed_runs = [
            prior for prior in run_history
            if prior["github_run_id"] != run["github_run_id"]
            and prior["run_completed_at"] is not None
            and prior["run_completed_at"] < run["run_created_at"]
        ]
        previous_failures = sum(
            1 for prior in prior_completed_runs
            if prior["conclusion"] == "failure"
        )
        previous_runs = len(prior_completed_runs)
        timestamp_aware = run["run_created_at"].replace(tzinfo=timezone.utc)
        recent_commit_count = sum(
            1 for date in commit_dates
            if timestamp_aware - timedelta(days=30) < date <= timestamp_aware
        )
        examples.append({
            **run,
            "previous_failures": previous_failures,
            "previous_runs": max(previous_runs, 1),
            "historical_failure_rate": (
                previous_failures / previous_runs if previous_runs else 0.0
            ),
            "test_count": 0,
            "test_failures": 0,
            "commit_frequency": round(recent_commit_count / 30.0, 2),
        })

    return {
        "repository": slug,
        "branch": branch,
        "runs_returned_by_github": len(runs),
        "labeled_runs_found": len(labeled_runs),
        "examples_collected": len(examples),
        "skipped_missing_commit": skipped_missing_commit,
        "skipped_commit_detail_limit": sum(
            1 for run in labeled_runs
            if run.get("head_sha") and run["head_sha"] not in commit_details
        ),
        "examples": examples,
    }
