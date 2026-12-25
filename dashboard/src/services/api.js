const API_BASE_URL = "http://127.0.0.1:8001/api/v1";

async function request(endpoint, options = {}) {
  const response = await fetch(`${API_BASE_URL}${endpoint}`, options);

  if (!response.ok) {
    let message = `${response.status} ${response.statusText}`;
    try {
      const body = await response.json();
      message = body.detail || message;
    } catch {
      // Keep the HTTP status message if the server returned no JSON body.
    }
    throw new Error(
      `API request failed: ${message}`
    );
  }

  return response.json();
}


function repositoryQuery(repository) {
  return repository ? `?repository=${encodeURIComponent(repository)}` : "";
}


export async function getAnalytics(repository = "") {
  return request(`/analytics${repositoryQuery(repository)}`);
}


export async function getPipelines(limit = 50, repository = "") {
  const params = new URLSearchParams({ limit: String(limit) });
  if (repository) params.set("repository", repository);
  return request(`/pipelines?${params.toString()}`);
}


export async function getShapAnalytics(repository = "") {
  return request(`/analytics/shap${repositoryQuery(repository)}`);
}


export async function getPipeline(id) {
  return request(`/pipelines/${id}`);
}


export async function predictRepository(repositoryUrl) {
  return request("/predict/repository", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ repository_url: repositoryUrl }),
  });
}


export async function syncRepositoryHistory(repositoryUrl) {
  return request("/repositories/sync", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ repository_url: repositoryUrl }),
  });
}
