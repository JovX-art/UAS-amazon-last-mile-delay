export type PolicyMode = "customer_first" | "balanced" | "precision_first";

export interface OrderPayload {
  agent_age: number;
  agent_rating: number;
  weather: string;
  traffic: string;
  vehicle: string;
  area: string;
  category: string;
  distance_km?: number;
  store_latitude?: number;
  store_longitude?: number;
  drop_latitude?: number;
  drop_longitude?: number;
  order_hour: number;
  order_day_of_week: number;
  policy: PolicyMode;
}

export interface PrescriptiveAction {
  category: string;
  priority: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  title: string;
  detail: string;
}

export interface RiskDriver {
  label: string;
  severity: "high" | "medium" | "ok";
}

export interface PredictionResponse {
  model_name: string;
  policy: PolicyMode;
  threshold: number;
  probability: number;
  probability_pct: number;
  is_delayed: boolean;
  status_label: string;
  risk_tier: {
    code: "high" | "medium" | "low";
    label: string;
    color: string;
  };
  sla_definition: string;
  engineered_features: Record<string, string | number>;
  location_source: string;
  risk_drivers: RiskDriver[];
  prescriptive_actions: PrescriptiveAction[];
}

export interface WhatIfResponse {
  baseline: PredictionResponse;
  counterfactual: PredictionResponse;
  delta_pp: number;
  risk_reduced: boolean;
}

export interface BatchOrderRow {
  order_id: string;
  Agent_Age: number;
  Agent_Rating: number;
  Weather: string;
  Traffic: string;
  Vehicle: string;
  Area: string;
  Category: string;
  Distance_km: number;
  Order_Hour: number;
  Is_Peak_Hour: number;
  probability_pct: number;
  risk_tier: "high" | "medium" | "low";
  risk_tier_label: string;
  status_label: string;
  is_delayed: boolean;
  primary_action: string;
  all_actions: string;
}

export interface BatchResponse {
  batch_id?: string;
  policy: PolicyMode;
  threshold: number;
  preview_count?: number;
  is_truncated_preview?: boolean;
  summary: {
    original_rows: number;
    dropped_corrupt_rows: number;
    imputed_rating_rows?: number;
    total_screened: number;
    high_risk_count: number;
    high_risk_pct: number;
    medium_risk_count: number;
    medium_risk_pct: number;
    low_risk_count: number;
    low_risk_pct: number;
    alert_count: number;
    alert_pct: number;
    alert_counts_by_policy?: Record<PolicyMode, number>;
    avg_risk_pct: number;
  };
  orders: BatchOrderRow[];
}

export interface ExecutiveAnalyticsData {
  dataset_summary: {
    raw_rows: number;
    clean_rows: number;
    train_rows: number;
    test_rows: number;
    delayed_rate_pct: number;
    best_model: string;
    optimal_threshold: number;
    test_accuracy: number;
    test_f1: number;
    test_roc_auc: number;
    test_pr_auc: number;
    test_recall: number;
    test_precision: number;
    gap_f1: number;
  };
  pareto_tiers: {
    tier: string;
    orders: number;
    order_share_pct: number;
    delay_rate_pct: number;
    delay_share_pct: number;
  }[];
  raw_vs_final: {
    metric: string;
    raw_global: number;
    raw_same_target: number;
    final_optimal: number;
  }[];
  feature_importance: {
    feature: string;
    importance: number;
    type: string;
  }[];
  area_distribution: {
    area: string;
    orders: number;
    delay_rate_pct: number;
    delay_share_pct: number;
  }[];
  vehicle_confounding: {
    vehicle: string;
    orders: number;
    delay_rate_pct: number;
    low_rating_pct: number;
    semi_urban_pct: number;
  }[];
  cost_policies: {
    mode: string;
    threshold: number;
    recall: number;
    precision: number;
    f1: number;
    alert_vol: number;
    missed_fn: number;
    error_cost: number;
  }[];
}

export interface HealthResponse {
  status: string;
  model_name: string;
  optimal_threshold: number;
  policy_thresholds: Record<PolicyMode, number>;
  features_count: number;
}

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:8000";

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      if (typeof err?.detail === "string") {
        msg = err.detail;
      } else if (Array.isArray(err?.detail)) {
        const parts = err.detail.map((item: { loc?: unknown[]; msg?: string }) => {
          const field = Array.isArray(item.loc)
            ? String(item.loc[item.loc.length - 1] ?? "input")
            : "input";
          return `${field}: ${item.msg ?? "tidak valid"}`;
        });
        msg = `Validasi input gagal — ${parts.join("; ")}`;
      }
    } catch {
      // ignore json parse error
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch(`${API_BASE_URL}/health`, { cache: "no-store" });
  return handleResponse<HealthResponse>(res);
}

export async function predictSingleOrder(payload: OrderPayload): Promise<PredictionResponse> {
  const res = await fetch(`${API_BASE_URL}/api/predict`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleResponse<PredictionResponse>(res);
}

export async function simulateWhatIf(
  baseOrder: OrderPayload,
  overrides: {
    agent_rating?: number;
    distance_km?: number;
    vehicle?: string;
    traffic?: string;
    weather?: string;
    order_hour?: number;
  },
  policy: PolicyMode
): Promise<WhatIfResponse> {
  const res = await fetch(`${API_BASE_URL}/api/what-if`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      base_order: baseOrder,
      overrides,
      policy,
    }),
  });
  return handleResponse<WhatIfResponse>(res);
}

export async function uploadBatchCsv(file: File, policy: PolicyMode): Promise<BatchResponse> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${API_BASE_URL}/api/batch?policy=${policy}&max_rows=50000`, {
    method: "POST",
    body: form,
  });
  return handleResponse<BatchResponse>(res);
}

export function getBatchExportUrl(
  batchId: string,
  tier: "high" | "all",
  policy: PolicyMode
): string {
  return `${API_BASE_URL}/api/batch/export/${encodeURIComponent(batchId)}?tier=${tier}&policy=${policy}`;
}

export async function fetchSampleBatch(policy: PolicyMode, n = 120): Promise<BatchResponse> {
  const res = await fetch(`${API_BASE_URL}/api/batch/sample?policy=${policy}&n=${n}`, {
    cache: "no-store",
  });
  return handleResponse<BatchResponse>(res);
}

export async function fetchExecutiveAnalytics(): Promise<ExecutiveAnalyticsData> {
  const res = await fetch(`${API_BASE_URL}/api/analytics`, { cache: "no-store" });
  return handleResponse<ExecutiveAnalyticsData>(res);
}
