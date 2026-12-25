import { useCallback, useEffect, useMemo, useState } from "react";

import {
  Activity,
  AlertTriangle,
  Brain,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Database,
  GitBranch,
  GitCommit,
  Layers3,
  Moon,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Sun,
  TrendingUp,
  X,
  Zap,
} from "lucide-react";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  getAnalytics,
  getPipelines,
  getShapAnalytics,
  getPipeline,
  predictRepository,
  syncRepositoryHistory,
} from "./services/api";


/* =========================================================
   HELPERS
========================================================= */

function formatFeatureName(name) {
  return name
    .replaceAll("_", " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}


function readRecentRepositoryUrls() {
  try {
    const recentUrls = JSON.parse(
      localStorage.getItem("ci-cd-recent-repository-urls") || "[]"
    );
    return Array.isArray(recentUrls) ? recentUrls.slice(0, 5) : [];
  } catch {
    return [];
  }
}


function formatDate(dateString) {
  if (!dateString) return "—";

  const date = new Date(dateString);

  if (Number.isNaN(date.getTime())) {
    return dateString;
  }

  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}


function getRiskClass(risk) {
  switch (risk?.toUpperCase()) {
    case "LOW":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";

    case "MEDIUM":
      return "bg-amber-50 text-amber-700 border-amber-200";

    case "HIGH":
      return "bg-orange-50 text-orange-700 border-orange-200";

    case "CRITICAL":
      return "bg-red-50 text-red-700 border-red-200";

    default:
      return "bg-slate-50 text-slate-700 border-slate-200";
  }
}


function getRiskBarClass(risk) {
  switch (risk?.toUpperCase()) {
    case "LOW":
      return "bg-emerald-500";

    case "MEDIUM":
      return "bg-amber-500";

    case "HIGH":
      return "bg-orange-500";

    case "CRITICAL":
      return "bg-red-500";

    default:
      return "bg-slate-400";
  }
}


function getProbabilityClass(probability) {
  if (probability >= 80) return "text-red-600";
  if (probability >= 60) return "text-orange-600";
  if (probability >= 30) return "text-amber-600";

  return "text-emerald-600";
}


/* =========================================================
   SMALL COMPONENTS
========================================================= */

function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  iconClass = "bg-indigo-50 text-indigo-600",
}) {
  return (
    <div className="stat-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {title}
          </p>

          <h3 className="text-3xl font-bold tracking-tight text-slate-900 mt-3">
            {value}
          </h3>

          {subtitle && (
            <p className="text-xs text-slate-400 mt-1">
              {subtitle}
            </p>
          )}
        </div>

        <div className={`p-3 rounded-xl ${iconClass}`}>
          <Icon size={20} />
        </div>
      </div>
    </div>
  );
}


function MetricsGrid({ title, metrics }) {
  return (
    <div className="mt-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {Object.entries(metrics).map(([metric, value]) => (
          <div key={metric} className="rounded-xl border border-slate-100 bg-white px-3 py-2.5">
            <p className="text-[11px] capitalize text-slate-400">{metric.replaceAll("_", " ")}</p>
            <p className="mt-1 text-sm font-bold text-slate-800">
              {value == null ? "N/A" : `${(Number(value) * 100).toFixed(1)}%`}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}


function RiskBadge({ risk }) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${getRiskClass(
        risk
      )}`}
    >
      {risk || "UNKNOWN"}
    </span>
  );
}


function PredictionBadge({ prediction }) {
  const failure = prediction?.toLowerCase() === "failure";

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
        failure
          ? "bg-red-50 text-red-600 border border-red-200"
          : "bg-emerald-50 text-emerald-600 border border-emerald-200"
      }`}
    >
      {failure ? (
        <AlertTriangle size={13} />
      ) : (
        <CheckCircle2 size={13} />
      )}

      {failure ? "Failure" : "Success"}
    </span>
  );
}


function RiskBar({ risk, count, total }) {
  const percentage =
    total > 0 ? Math.round((count / total) * 100) : 0;

  return (
    <div className="mb-4">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <span
            className={`w-2.5 h-2.5 rounded-full ${getRiskBarClass(
              risk
            )}`}
          />

          <span className="text-sm font-medium text-slate-700">
            {risk}
          </span>
        </div>

        <span className="text-sm text-slate-500">
          {count}
        </span>
      </div>

      <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full ${getRiskBarClass(
            risk
          )}`}
          style={{
            width: `${percentage}%`,
          }}
        />
      </div>
    </div>
  );
}


function getPreventionSteps(pipeline) {
  if (!pipeline) return [];

  const featureGroups = {
    history: ["previous_failures", "historical_failure_rate", "previous_runs"],
    code: ["files_changed", "lines_added", "lines_deleted"],
    tests: ["test_failures", "test_count"],
    dependencies: ["dependency_changes"],
    duration: ["build_duration"],
    cadence: ["commit_frequency"],
  };
  const groupByFeature = Object.fromEntries(
    Object.entries(featureGroups).flatMap(([group, features]) =>
      features.map((feature) => [feature, group])
    )
  );
  const drivers = (pipeline.explanation || [])
    .filter((item) => Number(item.impact) > 0 && groupByFeature[item.feature])
    .sort((first, second) => Number(second.impact) - Number(first.impact));
  const selectedGroups = [];
  const steps = [];

  for (const driver of drivers) {
    const group = groupByFeature[driver.feature];
    if (selectedGroups.includes(group)) continue;
    selectedGroups.push(group);

    if (group === "history") {
      const failureRate = Number(pipeline.historical_failure_rate || 0) * 100;
      steps.push({
        title: "Break the repeat failure cycle",
        detail: `${pipeline.previous_failures || 0} failures across ${pipeline.previous_runs || 0} recorded runs (${failureRate.toFixed(1)}%). Inspect recent failed job logs, fix the recurring cause, and add a regression test before retrying.`,
      });
    } else if (group === "code") {
      steps.push({
        title: "Reduce change risk",
        detail: `The latest commit changes ${pipeline.files_changed || 0} files (+${pipeline.lines_added || 0}/-${pipeline.lines_deleted || 0} lines). Split unrelated work into smaller changes and run focused tests plus the full required CI suite before merging.`,
      });
    } else if (group === "tests") {
      const failures = Number(pipeline.test_failures || 0);
      steps.push({
        title: "Stabilize the test suite",
        detail: failures > 0
          ? `${failures} test failures appear in the available run data. Fix the failing cases and add regression coverage before making this branch mergeable.`
          : "Review the tests covering the changed paths, add missing regression cases, and make the relevant test jobs required checks.",
      });
    } else if (group === "dependencies") {
      steps.push({
        title: "Validate dependency updates",
        detail: `${pipeline.dependency_changes || 0} dependency file changes were detected. Keep lockfiles in sync, use pinned or bounded versions, and run a clean install plus security and compatibility checks in CI.`,
      });
    } else if (group === "duration") {
      const minutes = Number(pipeline.build_duration || 0) / 60;
      steps.push({
        title: "Make slow jobs more reliable",
        detail: `Recent workflow duration averages about ${minutes.toFixed(1)} minutes. Find the slow or unstable jobs, cache repeatable dependencies, and set timeouts based on measured runtime.`,
      });
    } else if (group === "cadence") {
      steps.push({
        title: "Validate the final branch state",
        detail: `This repository averages ${Number(pipeline.commit_frequency || 0).toFixed(2)} commits per day recently. Re-run required checks on the final commit after rebases or late changes, and avoid relying on a green run from an older revision.`,
      });
    }

    if (steps.length === 3) break;
  }

  if (steps.length === 0) {
    return [
      {
        title: "Protect the latest change",
        detail: "Run the full required workflow on the latest commit and review any failed or flaky jobs before merging.",
      },
      {
        title: "Add regression coverage",
        detail: "Cover the changed code paths with focused tests and keep those tests as required checks for this repository.",
      },
    ];
  }

  return steps;
}


/* =========================================================
   PIPELINE DETAIL DRAWER
========================================================= */

function PipelineDetail({
  pipeline,
  loading,
  onClose,
}) {
  if (!pipeline && !loading) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50">
      {/* Overlay */}
      <div
        className="absolute inset-0 bg-slate-900/15 backdrop-blur-[2px]"
        onClick={onClose}
      />

      {/* Drawer */}
      <div className="absolute right-0 top-0 h-full w-[100vw] max-w-none bg-white shadow-2xl overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-white/95 backdrop-blur border-b border-slate-200 px-6 py-5">
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600">
                  <Activity size={18} />
                </div>

                <div>
                  <p className="text-xs font-medium text-slate-400 uppercase tracking-wide">
                    Pipeline Analysis
                  </p>

                  <h2 className="text-xl font-bold text-slate-900">
                    Pipeline #{pipeline?.id || "—"}
                  </h2>
                </div>
              </div>
            </div>

            <button
              onClick={onClose}
              className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 transition"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {loading ? (
          <div className="p-8">
            <div className="animate-pulse space-y-5">
              <div className="h-32 bg-slate-100 rounded-2xl" />
              <div className="h-24 bg-slate-100 rounded-2xl" />
              <div className="h-80 bg-slate-100 rounded-2xl" />
            </div>
          </div>
        ) : (
          <div className="p-6 space-y-6">

            {/* =================================================
                PREDICTION SUMMARY
            ================================================= */}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
                <p className="text-sm text-slate-500">
                  Prediction
                </p>

                <div className="mt-3">
                  <PredictionBadge
                    prediction={pipeline?.prediction}
                  />
                </div>
              </div>


              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
                <p className="text-sm text-slate-500">
                  Risk Level
                </p>

                <div className="mt-3">
                  <RiskBadge risk={pipeline?.risk_level} />
                </div>
              </div>

            </div>


            {/* =================================================
                PROBABILITY
            ================================================= */}

            <div className="rounded-2xl border border-slate-200 p-5">

              <div className="flex items-center justify-between mb-4">

                <div>
                  <p className="text-sm text-slate-500">
                    Failure Probability
                  </p>

                  <h3
                    className={`text-4xl font-bold mt-1 ${getProbabilityClass(
                      pipeline?.failure_percentage || 0
                    )}`}
                  >
                    {pipeline?.failure_percentage ?? 0}%
                  </h3>
                </div>

                <div className="p-3 rounded-xl bg-indigo-50 text-indigo-600">
                  <TrendingUp size={22} />
                </div>

              </div>


              <div className="h-3 bg-slate-100 rounded-full overflow-hidden">

                <div
                  className={`h-full rounded-full transition-all duration-700 ${
                    pipeline?.failure_percentage >= 80
                      ? "bg-red-500"
                      : pipeline?.failure_percentage >= 60
                      ? "bg-orange-500"
                      : pipeline?.failure_percentage >= 30
                      ? "bg-amber-500"
                      : "bg-emerald-500"
                  }`}
                  style={{
                    width: `${Math.min(
                      100,
                      Math.max(
                        0,
                        pipeline?.failure_percentage || 0
                      )
                    )}%`,
                  }}
                />

              </div>

              <div className="flex justify-between mt-2 text-xs text-slate-400">
                <span>0%</span>
                <span>50%</span>
                <span>100%</span>
              </div>

            </div>


            {/* =================================================
                INPUT FEATURES
            ================================================= */}

            <div>

              <div className="flex items-center gap-2 mb-4">
                <Database
                  size={18}
                  className="text-indigo-600"
                />

                <h3 className="font-bold text-slate-900">
                  Pipeline Features
                </h3>
              </div>


              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">

                {[
                  ["Files Changed", pipeline?.files_changed],
                  ["Lines Added", pipeline?.lines_added],
                  ["Lines Deleted", pipeline?.lines_deleted],
                  ["Previous Failures", pipeline?.previous_failures],
                  ["Previous Runs", pipeline?.previous_runs],
                  [
                    "Historical Failure Rate",
                    pipeline?.historical_failure_rate != null
                      ? `${(
                          pipeline.historical_failure_rate * 100
                        ).toFixed(1)}%`
                      : "—",
                  ],
                  ["Test Count", pipeline?.test_count],
                  ["Test Failures", pipeline?.test_failures],
                  ["Build Duration", `${pipeline?.build_duration ?? "—"}s`],
                  ["Dependency Changes", pipeline?.dependency_changes],
                  ["Commit Frequency", pipeline?.commit_frequency],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className="border border-slate-200 rounded-xl p-3"
                  >
                    <p className="text-xs text-slate-400">
                      {label}
                    </p>

                    <p className="text-sm font-semibold text-slate-800 mt-1">
                      {value ?? "—"}
                    </p>
                  </div>
                ))}

              </div>

            </div>


            {/* =================================================
                SHAP EXPLANATION
            ================================================= */}

            <div>

              <div className="flex items-center justify-between mb-4">

                <div className="flex items-center gap-2">
                  <Brain
                    size={18}
                    className="text-indigo-600"
                  />

                  <h3 className="font-bold text-slate-900">
                    AI Explanation
                  </h3>
                </div>

                <span className="text-xs text-slate-400">
                  SHAP
                </span>

              </div>


              <div className="space-y-3">

                {(pipeline?.explanation || []).map(
                  (item, index) => {

                    const positive =
                      item.direction ===
                      "increases_failure_risk";

                    const magnitude =
                      Math.min(
                        100,
                        Math.abs(item.impact) * 100
                      );

                    return (
                      <div
                        key={`${item.feature}-${index}`}
                        className="border border-slate-200 rounded-xl p-4"
                      >

                        <div className="flex items-center justify-between gap-4">

                          <div className="min-w-0">

                            <p className="text-sm font-semibold text-slate-800 truncate">
                              {formatFeatureName(
                                item.feature
                              )}
                            </p>

                            <p
                              className={`text-xs mt-1 ${
                                positive
                                  ? "text-red-500"
                                  : "text-emerald-500"
                              }`}
                            >
                              {positive
                                ? "Increases failure risk"
                                : "Decreases failure risk"}
                            </p>

                          </div>


                          <span
                            className={`text-sm font-bold ${
                              positive
                                ? "text-red-600"
                                : "text-emerald-600"
                            }`}
                          >
                            {item.impact > 0 ? "+" : ""}
                            {Number(item.impact).toFixed(3)}
                          </span>

                        </div>


                        <div className="mt-3 h-2 bg-slate-100 rounded-full overflow-hidden">

                          <div
                            className={`h-full rounded-full ${
                              positive
                                ? "bg-red-400"
                                : "bg-emerald-400"
                            }`}
                            style={{
                              width: `${magnitude}%`,
                            }}
                          />

                        </div>

                      </div>
                    );
                  }
                )}

              </div>

            </div>


            {/* =================================================
                TIMESTAMP
            ================================================= */}

            <div className="flex items-center gap-2 text-xs text-slate-400 pt-2">
              <Clock3 size={14} />

              <span>
                Created {formatDate(pipeline?.created_at)}
              </span>
            </div>

          </div>
        )}
      </div>
    </div>
  );
}


/* =========================================================
   MAIN APP
========================================================= */

export default function App() {

  const [analytics, setAnalytics] = useState(null);
  const [pipelines, setPipelines] = useState([]);
  const [shapData, setShapData] = useState([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [error, setError] = useState("");

  const [selectedPipeline, setSelectedPipeline] =
    useState(null);

  const [detailLoading, setDetailLoading] =
    useState(false);

  const [repositoryUrl, setRepositoryUrl] = useState("");
  const [repositorySubmitting, setRepositorySubmitting] = useState(false);
  const [repositorySyncing, setRepositorySyncing] = useState(false);
  const [repositoryMessage, setRepositoryMessage] = useState("");
  const [repositoryPrediction, setRepositoryPrediction] = useState(null);
  const [repositorySyncResult, setRepositorySyncResult] = useState(null);
  const [activeRepository, setActiveRepository] = useState(
    () => localStorage.getItem("ci-cd-dashboard-repository") || ""
  );
  const [recentRepositoryUrls, setRecentRepositoryUrls] = useState(
    readRecentRepositoryUrls
  );
  const [activeSection, setActiveSection] = useState("dashboard");
  const [theme, setTheme] = useState(
    () => localStorage.getItem("ci-cd-dashboard-theme") || "light"
  );

  const sidebarItems = [
    { id: "dashboard", label: "Dashboard", icon: Activity },
    { id: "analytics", label: "Data & Analytics", icon: Database },
    { id: "pipelines", label: "Pipelines", icon: GitBranch },
    { id: "model-insights", label: "Model Insights", icon: Brain },
  ];

  function navigateToSection(sectionId) {
    setActiveSection(sectionId);
    document.getElementById(sectionId)?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  useEffect(() => {
    localStorage.setItem("ci-cd-dashboard-theme", theme);
    document.documentElement.dataset.theme = theme;
  }, [theme]);


  /* =========================================================
     LOAD DASHBOARD
  ========================================================= */

    const loadDashboard = useCallback(async (showRefreshing = false, repository = activeRepository) => {

      try {

        if (showRefreshing) {
          setRefreshing(true);
        } else {
          setLoading(true);
        }

        setError("");

        const [
          analyticsResponse,
          pipelinesResponse,
          shapResponse,
        ] = await Promise.all([
          getAnalytics(repository),
          getPipelines(50, repository),
          getShapAnalytics(repository),
        ]);

        setAnalytics(analyticsResponse);

        if (Array.isArray(pipelinesResponse)) {

          setPipelines(pipelinesResponse);

        } else if (
          Array.isArray(pipelinesResponse?.predictions)
        ) {

          setPipelines(pipelinesResponse.predictions);

        } else if (
          Array.isArray(pipelinesResponse?.records)
        ) {

          setPipelines(pipelinesResponse.records);

        } else {

          setPipelines([]);

        }

        if (Array.isArray(shapResponse)) {

          setShapData(shapResponse);

        } else if (
          Array.isArray(shapResponse?.features)
        ) {

          setShapData(shapResponse.features);

        } else {

          setShapData([]);

        }

      } catch (err) {

        console.error(err);

        setError(
          "Unable to connect to the backend. Make sure FastAPI is running on port 8001."
        );

      } finally {

        setLoading(false);
        setRefreshing(false);

      }

    }, [activeRepository]);


  /* =========================================================
     INITIAL LOAD
  ========================================================= */

  useEffect(() => {

    queueMicrotask(() => {
      loadDashboard();
    });

  }, [loadDashboard]);


  /* =========================================================
     AUTO REFRESH — 15 SECONDS
  ========================================================= */

  useEffect(() => {

    const interval = setInterval(() => {

      loadDashboard(true);

    }, 15000);

    return () => clearInterval(interval);

  }, [loadDashboard]);


  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visibleSection = entries
          .filter((entry) => entry.isIntersecting)
          .sort((first, second) => second.intersectionRatio - first.intersectionRatio)[0];

        if (visibleSection) {
          setActiveSection(visibleSection.target.id);
        }
      },
      { rootMargin: "-15% 0px -70% 0px", threshold: [0, 0.1, 0.25] }
    );

    ["analytics", "pipelines", "model-insights"].forEach((sectionId) => {
      const section = document.getElementById(sectionId);
      if (section) observer.observe(section);
    });

    return () => observer.disconnect();
  }, []);


  /* =========================================================
     PIPELINE DETAIL
  ========================================================= */

  async function handlePipelineClick(pipeline) {

    setSelectedPipeline(pipeline);
    setDetailLoading(true);

    try {

      const detail = await getPipeline(pipeline.id);

      setSelectedPipeline(detail);

    } catch (err) {

      console.error(
        "Failed to load pipeline detail:",
        err
      );

    } finally {

      setDetailLoading(false);

    }
  }


  async function handleRepositorySubmit(event) {
    event.preventDefault();
    const submittedUrl = repositoryUrl.trim();
    setRepositorySubmitting(true);
    setRepositoryMessage("");
    setRepositoryPrediction(null);
    setRepositorySyncResult(null);
    setSelectedPipeline(null);

    try {
      const result = await predictRepository(submittedUrl);
      setRepositoryPrediction(result);
      setActiveRepository(result.repository);
      localStorage.setItem("ci-cd-dashboard-repository", result.repository);
      const nextRecentUrls = [
        submittedUrl,
        ...recentRepositoryUrls.filter(
          (url) => url.toLowerCase() !== submittedUrl.toLowerCase()
        ),
      ].slice(0, 5);
      setRecentRepositoryUrls(nextRecentUrls);
      localStorage.setItem(
        "ci-cd-recent-repository-urls",
        JSON.stringify(nextRecentUrls)
      );
      setRepositoryMessage(
        `Prediction loaded for ${result.repository} (${result.branch}).`
      );
      await loadDashboard(true, result.repository);
    } catch (err) {
      setRepositoryMessage(err.message || "Unable to predict this repository.");
    } finally {
      setRepositorySubmitting(false);
    }
  }


  async function handleRepositorySync() {
    const submittedUrl = repositoryUrl.trim();
    if (!submittedUrl) return;

    setRepositorySyncing(true);
    setRepositoryMessage("");
    setRepositorySyncResult(null);
    try {
      const result = await syncRepositoryHistory(submittedUrl);
      setRepositorySyncResult(result);
      setActiveRepository(result.repository);
      localStorage.setItem("ci-cd-dashboard-repository", result.repository);
      const nextRecentUrls = [
        submittedUrl,
        ...recentRepositoryUrls.filter(
          (url) => url.toLowerCase() !== submittedUrl.toLowerCase()
        ),
      ].slice(0, 5);
      setRecentRepositoryUrls(nextRecentUrls);
      localStorage.setItem(
        "ci-cd-recent-repository-urls",
        JSON.stringify(nextRecentUrls)
      );
      setRepositoryMessage(
        `Synced ${result.examples_saved} real workflow examples from ${result.repository}.`
      );
      await loadDashboard(true, result.repository);
    } catch (err) {
      setRepositoryMessage(err.message || "Unable to sync repository workflow history.");
    } finally {
      setRepositorySyncing(false);
    }
  }


  function clearRepositoryFilter() {
    setActiveRepository("");
    localStorage.removeItem("ci-cd-dashboard-repository");
    setRepositoryPrediction(null);
    setRepositoryMessage("");
  }


  /* =========================================================
     DERIVED DATA
  ========================================================= */

  const totalPipelines =
    analytics?.total_pipelines ??
    pipelines.length ??
    0;

  const predictedFailures =
    analytics?.predicted_failures ??
    pipelines.filter(
      (p) =>
        p.prediction?.toLowerCase() ===
        "failure"
    ).length;

  const failureRate =
    analytics?.failure_rate ??
    (totalPipelines > 0
      ? (predictedFailures / totalPipelines) * 100
      : 0);


  const averageProbability =
    analytics?.average_failure_probability ??
    (pipelines.length > 0
      ? pipelines.reduce(
          (sum, p) =>
            sum +
            Number(
              p.failure_percentage ??
                (Number(p.failure_probability ?? 0) * 100)
            ),
          0
        ) / pipelines.length
      : 0);


  const riskDistribution =
    analytics?.risk_distribution ?? {};


  const highCriticalCount =
    (riskDistribution.HIGH || 0) +
    (riskDistribution.CRITICAL || 0);


  /* =========================================================
     CHART DATA
  ========================================================= */

  const probabilityChartData = useMemo(() => {

    return [...pipelines]
      .sort(
        (a, b) =>
          new Date(a.created_at) -
          new Date(b.created_at)
      )
      .map((pipeline) => ({
        id: pipeline.id,
        name: `#${pipeline.id}`,
        probability: Number(
          pipeline.failure_percentage ??
            Number(
              pipeline.failure_probability ?? 0
            ) * 100
        ),
        risk: pipeline.risk_level,
      }));

  }, [pipelines]);


  /* =========================================================
     RECENT PIPELINES
  ========================================================= */

  const recentPipelines = useMemo(() => {

    return [...pipelines].sort(
      (a, b) =>
        new Date(b.created_at) -
        new Date(a.created_at)
    );

  }, [pipelines]);


  const latestRepositoryPipeline = recentPipelines[0] || null;
  const preventionSteps = useMemo(
    () => getPreventionSteps(latestRepositoryPipeline),
    [latestRepositoryPipeline]
  );


  /* =========================================================
     TOP SHAP FACTORS
  ========================================================= */

  const topShapFactors = useMemo(() => {

    return [...shapData]
      .sort(
        (a, b) =>
          Number(b.average_absolute_impact || 0) -
          Number(a.average_absolute_impact || 0)
      )
      .slice(0, 5);

  }, [shapData]);


  /* =========================================================
     LOADING
  ========================================================= */

  if (loading) {

    return (
      <div className={`min-h-screen bg-[#f5f7fb] flex items-center justify-center theme-${theme}`}>

        <div className="text-center">

          <div className="w-14 h-14 rounded-2xl bg-indigo-600 text-white flex items-center justify-center mx-auto mb-4 animate-pulse">
            <Brain size={28} />
          </div>

          <h2 className="text-lg font-bold text-slate-800">
            Loading AI Dashboard
          </h2>

          <p className="text-sm text-slate-400 mt-1">
            Connecting to prediction engine...
          </p>

        </div>

      </div>
    );
  }


  /* =========================================================
     ERROR
  ========================================================= */

  if (error) {

    return (
      <div className={`min-h-screen bg-[#f5f7fb] flex items-center justify-center p-6 theme-${theme}`}>

        <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-md text-center shadow-sm">

          <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-4">
            <ShieldAlert size={28} />
          </div>

          <h2 className="text-lg font-bold text-slate-900">
            Backend Unavailable
          </h2>

          <p className="text-sm text-slate-500 mt-2">
            {error}
          </p>

          <button
            onClick={() => loadDashboard()}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold transition"
          >
            <RefreshCw size={16} />
            Retry Connection
          </button>

        </div>

      </div>
    );
  }


  /* =========================================================
     DASHBOARD
  ========================================================= */

  return (
    <div className={`dashboard-shell min-h-screen bg-[#f5f7fb] text-slate-900 theme-${theme}`}>

      <div className="flex min-h-screen">

        {/* =================================================
            SIDEBAR
        ================================================= */}

        <aside className="hidden lg:flex sticky top-0 h-screen w-64 shrink-0 bg-white border-r border-slate-200 flex-col">

          <div className="p-6 border-b border-slate-100">

            <div className="flex items-center gap-3">

              <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
                <Brain size={21} />
              </div>

              <div>
                <h1 className="font-bold text-slate-900">
                  CI/CD AI
                </h1>

                <p className="text-xs text-slate-400">
                  Failure Prediction
                </p>
              </div>

            </div>

          </div>


          <nav aria-label="Dashboard sections" className="p-4 space-y-1 flex-1">
            {sidebarItems.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => navigateToSection(id)}
                aria-current={activeSection === id ? "location" : undefined}
                className={`w-full px-3 py-2.5 rounded-xl flex items-center gap-3 text-sm font-semibold text-left transition ${
                  activeSection === id
                    ? "bg-indigo-50 text-indigo-700"
                    : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                }`}
              >
                <Icon size={18} />
                {label}
              </button>
            ))}
          </nav>


          <div className="p-4">

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">

              <div className="flex items-center gap-2 mb-2">
                <Zap
                  size={15}
                  className="text-indigo-600"
                />

                <span className="text-xs font-semibold text-slate-700">
                  AI Engine
                </span>
              </div>

              <p className="text-xs text-slate-400">
                XGBoost prediction engine with SHAP explainability.
              </p>

            </div>

          </div>

        </aside>


        {/* =================================================
            MAIN CONTENT
        ================================================= */}

        <main id="dashboard" className="flex-1 min-w-0 scroll-mt-4">

          {/* HEADER */}

          <header className="dashboard-header sticky top-0 z-20 bg-white/95 border-b border-slate-200 px-5 sm:px-8 py-4 backdrop-blur">

            <div className="flex items-center justify-between">

              <div className="min-w-0">

                <p className="text-xs text-slate-400 font-medium">
                  AI / CI-CD MONITORING
                </p>

                <h2 className="text-xl font-bold text-slate-900 mt-1">
                  Pipeline Intelligence
                </h2>
                {activeRepository && (
                  <p className="mt-1 max-w-[55vw] truncate text-xs text-slate-500">
                    Viewing {activeRepository}
                  </p>
                )}

              </div>


              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTheme(theme === "light" ? "dark" : "light")}
                  aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
                  title={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-100"
                >
                  {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
                  <span className="hidden sm:inline">{theme === "light" ? "Dark mode" : "Light mode"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => loadDashboard(true)}
                  disabled={refreshing}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
                >
                  <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} />
                  <span className="hidden sm:inline">Refresh</span>
                </button>
              </div>

            </div>

          </header>


          <div className="dashboard-page-content mx-auto w-full max-w-[1600px] space-y-6 p-4 sm:p-6 xl:p-8">

            <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm">
              {activeRepository && (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-indigo-50 px-4 py-3">
                  <p className="text-sm text-indigo-900">
                    Dashboard showing <span className="font-bold">{activeRepository}</span> only
                  </p>
                  <button
                    type="button"
                    onClick={clearRepositoryFilter}
                    className="text-xs font-semibold text-indigo-700 underline decoration-indigo-300 underline-offset-2 hover:text-indigo-900"
                  >
                    Show all repositories
                  </button>
                </div>
              )}
              <div className="flex items-start gap-3 mb-4">
                <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-600">
                  <GitBranch size={19} />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900">Analyze a GitHub repository</h3>
                  <p className="text-sm text-slate-500 mt-1">
                    Get a fresh risk prediction or sync real workflow history for evaluation.
                  </p>
                </div>
              </div>

              <form onSubmit={handleRepositorySubmit} className="flex flex-col sm:flex-row gap-3">
                <label className="sr-only" htmlFor="repository-url">GitHub repository URL</label>
                <input
                  id="repository-url"
                  type="url"
                  required
                  list="recent-repository-urls"
                  disabled={repositorySubmitting || repositorySyncing}
                  value={repositoryUrl}
                  onChange={(event) => {
                    setRepositoryUrl(event.target.value);
                    setRepositorySyncResult(null);
                    setRepositoryMessage("");
                  }}
                  placeholder="https://github.com/owner/repository"
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-800 outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                />
                <datalist id="recent-repository-urls">
                  {recentRepositoryUrls.map((url) => (
                    <option key={url} value={url} />
                  ))}
                </datalist>
                <button
                  type="submit"
                  disabled={repositorySubmitting || repositorySyncing || !repositoryUrl.trim()}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Zap size={16} className={repositorySubmitting ? "animate-pulse" : ""} />
                  {repositorySubmitting ? "Analyzing…" : "Load prediction"}
                </button>
                <button
                  type="button"
                  onClick={handleRepositorySync}
                  disabled={repositorySubmitting || repositorySyncing || !repositoryUrl.trim()}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <RefreshCw size={16} className={repositorySyncing ? "animate-spin" : ""} />
                  {repositorySyncing ? "Syncing runs…" : "Sync & evaluate"}
                </button>
              </form>

              {recentRepositoryUrls.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400">
                    <Clock3 size={13} /> Recent:
                  </span>
                  {recentRepositoryUrls.map((url) => (
                    <button
                      key={url}
                      type="button"
                      onClick={() => {
                        setRepositoryUrl(url);
                        setRepositorySyncResult(null);
                        setRepositoryMessage("");
                      }}
                      className="max-w-full truncate rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
                      title={`Use ${url}`}
                    >
                      {url.replace(/^https:\/\/github\.com\//i, "")}
                    </button>
                  ))}
                </div>
              )}

              <p className="mt-3 text-xs text-slate-500">
                Recent workflow history and commit changes are used when GitHub exposes them. Test counts are unavailable from repository metadata alone.
              </p>
              {repositoryMessage && (
                <p role="status" className={`mt-3 text-sm ${repositoryMessage.startsWith("Prediction loaded") ? "text-emerald-700" : "text-red-600"}`}>
                  {repositoryMessage}
                </p>
              )}
              {repositoryPrediction && (
                <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border border-indigo-100 bg-indigo-50/70 px-4 py-3">
                  <div>
                    <p className="text-xs font-medium text-slate-500">Latest repository prediction</p>
                    <p className="mt-1 font-bold capitalize text-slate-900">{repositoryPrediction.prediction}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-500">Failure probability</p>
                    <p className="mt-1 font-bold text-slate-900">{Number(repositoryPrediction.failure_percentage).toFixed(1)}%</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-500">Risk level</p>
                    <div className="mt-1"><RiskBadge risk={repositoryPrediction.risk_level} /></div>
                  </div>
                  <div className="min-w-0 flex-1 text-xs text-slate-500">
                    {repositoryPrediction.repository} · {repositoryPrediction.branch}
                    {repositoryPrediction.commit_sha && ` · ${repositoryPrediction.commit_sha.slice(0, 7)}`}
                  </div>
                </div>
              )}
              {repositorySyncResult && repositorySyncResult.repository === activeRepository && (
                <div className="evaluation-panel mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="rounded-xl bg-emerald-50 p-2.5 text-emerald-600">
                        <CheckCircle2 size={18} />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-800">Real workflow history synced</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {repositorySyncResult.sample_count} runs · {repositorySyncResult.success_count} passed · {repositorySyncResult.failure_count} failed
                        </p>
                      </div>
                    </div>
                    <span className="max-w-full truncate rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600">
                      {repositorySyncResult.repository}
                    </span>
                  </div>

                  <details className="mt-4 border-t border-slate-200 pt-3">
                    <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold text-indigo-700">
                      <span>View model evaluation</span>
                      <ChevronRight size={16} className="transition-transform open:rotate-90" />
                    </summary>

                    {repositorySyncResult.current_model_metrics && (
                      <MetricsGrid
                        title="Current model on collected runs"
                        metrics={repositorySyncResult.current_model_metrics}
                      />
                    )}

                    {repositorySyncResult.temporal_candidate_metrics && (
                      <MetricsGrid
                        title={`Candidate · trained on ${repositorySyncResult.candidate_training_count}, tested on latest ${repositorySyncResult.candidate_test_count}`}
                        metrics={repositorySyncResult.temporal_candidate_metrics}
                      />
                    )}

                    <p className="mt-3 text-xs leading-relaxed text-slate-500">{repositorySyncResult.message}</p>
                    {!repositorySyncResult.test_features_available && (
                      <p className="mt-2 text-xs text-amber-700">
                        Test counts aren’t available from GitHub run metadata, so those model inputs are zero.
                      </p>
                    )}
                  </details>
                </div>
              )}
            </section>


            {/* =================================================
                STATS
            ================================================= */}

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">

              <StatCard
                title="Total Pipelines"
                value={totalPipelines}
                subtitle="Unique GitHub runs or commits"
                icon={Layers3}
              />

              <StatCard
                title="Predicted Failures"
                value={predictedFailures}
                subtitle={`${Number(
                  failureRate
                ).toFixed(1)}% failure rate`}
                icon={AlertTriangle}
                iconClass="bg-red-50 text-red-600"
              />

              <StatCard
                title="Avg. Failure Probability"
                value={`${Number(
                  averageProbability
                ).toFixed(1)}%`}
                subtitle="Across analyzed pipelines"
                icon={TrendingUp}
                iconClass="bg-amber-50 text-amber-600"
              />

              <StatCard
                title="High / Critical Risk"
                value={highCriticalCount}
                subtitle="Pipelines needing attention"
                icon={ShieldAlert}
                iconClass="bg-orange-50 text-orange-600"
              />

            </div>


            {/* =================================================
                CHART + RISK
            ================================================= */}

            <div id="analytics" className="grid grid-cols-1 xl:grid-cols-3 gap-6 scroll-mt-6">

              {/* Probability chart */}

              <div className="xl:col-span-2 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">

                <div className="flex items-start justify-between mb-6">

                  <div>

                    <div className="flex items-center gap-2">

                      <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600">
                        <TrendingUp size={17} />
                      </div>

                      <h3 className="font-bold text-slate-900">
                        Failure Probability Trend
                      </h3>

                    </div>

                    <p className="text-xs text-slate-400 mt-2">
                      AI-predicted probability across recent pipelines
                    </p>

                  </div>

                  <span className="text-xs text-slate-400">
                    {pipelines.length} runs
                  </span>

                </div>


                <div className="h-[280px]">

                  {probabilityChartData.length > 0 ? (

                    <ResponsiveContainer
                      width="100%"
                      height="100%"
                    >

                      <AreaChart
                        data={probabilityChartData}
                        margin={{
                          top: 10,
                          right: 10,
                          left: -15,
                          bottom: 0,
                        }}
                      >

                        <defs>

                          <linearGradient
                            id="probabilityGradient"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >

                            <stop
                              offset="0%"
                              stopColor="#6366f1"
                              stopOpacity={0.25}
                            />

                            <stop
                              offset="100%"
                              stopColor="#6366f1"
                              stopOpacity={0.02}
                            />

                          </linearGradient>

                        </defs>


                        <CartesianGrid
                          strokeDasharray="3 3"
                          vertical={false}
                          stroke="#e2e8f0"
                        />

                        <XAxis
                          dataKey="name"
                          tick={{
                            fontSize: 11,
                            fill: "#94a3b8",
                          }}
                          axisLine={false}
                          tickLine={false}
                        />

                        <YAxis
                          domain={[0, 100]}
                          tickFormatter={(value) =>
                            `${value}%`
                          }
                          tick={{
                            fontSize: 11,
                            fill: "#94a3b8",
                          }}
                          axisLine={false}
                          tickLine={false}
                        />

                        <Tooltip
                          contentStyle={{
                            background: "#ffffff",
                            border:
                              "1px solid #e2e8f0",
                            borderRadius: "12px",
                            boxShadow:
                              "0 10px 30px rgba(15, 23, 42, 0.08)",
                          }}
                          formatter={(value) => [
                            `${Number(value).toFixed(
                              1
                            )}%`,
                            "Failure Probability",
                          ]}
                        />

                        <Area
                          type="monotone"
                          dataKey="probability"
                          stroke="#6366f1"
                          strokeWidth={2.5}
                          fill="url(#probabilityGradient)"
                          activeDot={{
                            r: 6,
                          }}
                        />

                      </AreaChart>

                    </ResponsiveContainer>

                  ) : (

                    <div className="h-full flex items-center justify-center text-sm text-slate-400">
                      No pipeline data available.
                    </div>

                  )}

                </div>

              </div>


              {/* Risk distribution */}

              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">

                <div className="flex items-center gap-2 mb-2">

                  <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600">
                    <ShieldAlert size={17} />
                  </div>

                  <h3 className="font-bold text-slate-900">
                    Risk Distribution
                  </h3>

                </div>

                <p className="text-xs text-slate-400 mb-7">
                  Current pipeline risk levels
                </p>


                <RiskBar
                  risk="LOW"
                  count={riskDistribution.LOW || 0}
                  total={totalPipelines}
                />

                <RiskBar
                  risk="MEDIUM"
                  count={riskDistribution.MEDIUM || 0}
                  total={totalPipelines}
                />

                <RiskBar
                  risk="HIGH"
                  count={riskDistribution.HIGH || 0}
                  total={totalPipelines}
                />

                <RiskBar
                  risk="CRITICAL"
                  count={riskDistribution.CRITICAL || 0}
                  total={totalPipelines}
                />

              </div>

            </div>


            {/* =================================================
                RECENT PIPELINES
            ================================================= */}

            <div id="pipelines" className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden scroll-mt-6">

              <div className="px-5 py-5 border-b border-slate-100">

                <div className="flex items-center justify-between">

                  <div>

                    <div className="flex items-center gap-2">

                      <GitBranch
                        size={18}
                        className="text-indigo-600"
                      />

                      <h3 className="font-bold text-slate-900">
                        Recent Pipelines
                      </h3>

                    </div>

                    <p className="text-xs text-slate-400 mt-1">
                      Click a pipeline to view AI analysis
                    </p>

                  </div>

                  <span className="text-xs text-slate-400">
                    Auto-refresh: 15s
                  </span>

                </div>

              </div>


              <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto">

                {recentPipelines.length === 0 ? (

                  <div className="p-8 text-center text-sm text-slate-400">
                    No pipelines found.
                  </div>

                ) : (

                  recentPipelines.map((pipeline) => (

                    <button
                      key={pipeline.id}
                      onClick={() =>
                        handlePipelineClick(
                          pipeline
                        )
                      }
                      className="w-full text-left px-5 py-4 hover:bg-slate-50 transition group"
                    >

                      <div className="flex items-center justify-between gap-4">

                        <div className="flex items-center gap-4 min-w-0">

                          <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-500 shrink-0">

                            <GitCommit size={18} />

                          </div>


                          <div className="min-w-0">

                            <div className="flex items-center gap-2 flex-wrap">

                              <span className="text-sm font-bold text-slate-800">
                                Pipeline #{pipeline.id}
                              </span>

                              <PredictionBadge
                                prediction={
                                  pipeline.prediction
                                }
                              />

                              <RiskBadge
                                risk={
                                  pipeline.risk_level
                                }
                              />

                            </div>

                            <p className="text-xs text-slate-400 mt-1">
                              {formatDate(
                                pipeline.created_at
                              )}
                            </p>

                          </div>

                        </div>


                        <div className="flex items-center gap-5 shrink-0">

                          <div className="hidden sm:block text-right">

                            <p className="text-xs text-slate-400">
                              Failure probability
                            </p>

                            <p
                              className={`text-sm font-bold mt-1 ${getProbabilityClass(
                                pipeline.failure_percentage ??
                                  pipeline.failure_probability *
                                    100
                              )}`}
                            >
                              {Number(
                                pipeline.failure_percentage ??
                                  (Number(pipeline.failure_probability ?? 0) * 100)
                              ).toFixed(1)}
                              %
                            </p>

                          </div>


                          <ChevronRight
                            size={18}
                            className="text-slate-300 group-hover:text-indigo-500 transition"
                          />

                        </div>

                      </div>

                    </button>

                  ))

                )}

              </div>

            </div>


            {/* =================================================
                MODEL INSIGHTS
            ================================================= */}

            <div id="model-insights" className="grid grid-cols-1 xl:grid-cols-2 gap-6 scroll-mt-6">


              {/* SHAP factors */}

              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">

                <div className="flex items-center justify-between mb-5">

                  <div>

                    <div className="flex items-center gap-2">

                      <Brain
                        size={18}
                        className="text-indigo-600"
                      />

                      <h3 className="font-bold text-slate-900">
                        Top AI Risk Factors
                      </h3>

                    </div>

                    <p className="text-xs text-slate-400 mt-1">
                      Global SHAP feature importance
                    </p>

                  </div>

                  <Sparkles
                    size={18}
                    className="text-indigo-400"
                  />

                </div>


                <div className="space-y-4">

                  {topShapFactors.length === 0 ? (

                    <p className="text-sm text-slate-400">
                      No SHAP data available.
                    </p>

                  ) : (

                    topShapFactors.map(
                      (factor) => {

                        const impact =
                          Number(
                            factor.average_absolute_impact ||
                              0
                          );

                        const width =
                          Math.min(
                            100,
                            impact * 100
                          );

                        return (
                          <div
                            key={factor.feature}
                          >

                            <div className="flex items-center justify-between mb-1.5">

                              <span className="text-sm font-medium text-slate-700">
                                {formatFeatureName(
                                  factor.feature
                                )}
                              </span>

                              <span className="text-xs font-semibold text-slate-500">
                                {impact.toFixed(3)}
                              </span>

                            </div>


                            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">

                              <div
                                className="h-full rounded-full bg-indigo-500"
                                style={{
                                  width: `${width}%`,
                                }}
                              />

                            </div>

                          </div>
                        );
                      }
                    )

                  )}

                </div>

              </div>


              {/* AI Insight */}

              <div className="bg-indigo-600 rounded-2xl p-6 text-white shadow-sm relative overflow-hidden">

                <div className="absolute -right-10 -top-10 w-40 h-40 rounded-full bg-white/10" />
                <div className="absolute -right-20 bottom-0 w-48 h-48 rounded-full bg-white/5" />


                <div className="relative">

                  <div className="flex items-center gap-2 mb-5">

                    <div className="p-2 rounded-lg bg-white/15">
                      <Sparkles size={18} />
                    </div>

                  <span className="font-bold">
                    AI Insight · Prevention plan
                  </span>

                  </div>


                  <h3 className="text-xl font-bold leading-snug">
                    {latestRepositoryPipeline
                      ? `Actions for ${activeRepository || latestRepositoryPipeline.repository || "the latest repository"}`
                      : "Analyze a repository to get prevention steps."}
                  </h3>

                  <p className="text-indigo-100 text-sm mt-3 leading-relaxed">
                    {latestRepositoryPipeline
                      ? `Based on the latest ${latestRepositoryPipeline.risk_level || ""} risk prediction (${Number(latestRepositoryPipeline.failure_percentage ?? Number(latestRepositoryPipeline.failure_probability || 0) * 100).toFixed(1)}% failure probability) and the features that raised its risk.`
                      : "Enter a GitHub URL above. The prevention plan will use that repository’s latest prediction and analysis."}
                  </p>

                  {latestRepositoryPipeline && (
                    <ol className="mt-5 space-y-3">
                      {preventionSteps.map((step, index) => (
                        <li key={step.title} className="flex items-start gap-3 rounded-xl bg-white/10 p-3">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/15 text-xs font-bold">
                            {index + 1}
                          </span>
                          <div>
                            <p className="text-sm font-semibold">{step.title}</p>
                            <p className="mt-1 text-xs leading-relaxed text-indigo-100">{step.detail}</p>
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}


                  <div className="mt-6 flex flex-wrap gap-2">

                    <span className="px-3 py-1.5 rounded-lg bg-white/10 text-xs font-medium">
                      XGBoost
                    </span>

                    <span className="px-3 py-1.5 rounded-lg bg-white/10 text-xs font-medium">
                      SHAP
                    </span>

                    <span className="px-3 py-1.5 rounded-lg bg-white/10 text-xs font-medium">
                      Real-time API
                    </span>

                  </div>

                </div>

              </div>

            </div>


            {/* FOOTER */}

            <div className="flex items-center justify-between pt-2 text-xs text-slate-400">

              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-emerald-500" />
                Backend connected
              </div>

              <span>
                AI-Based CI/CD Failure Prediction System
              </span>

            </div>

          </div>

        </main>

      </div>


      {/* =====================================================
          DETAIL DRAWER
      ===================================================== */}

      {selectedPipeline && (
        <PipelineDetail
          pipeline={selectedPipeline}
          loading={detailLoading}
          onClose={() =>
            setSelectedPipeline(null)
          }
        />
      )}

    </div>
  );
}
