export interface ScenarioPreset {
  id: string;
  name: string;
  badge: string;
  badgeColor: string;
  description: string;
  locationMode: "coordinates" | "distance";
  values: {
    agent_age: number;
    agent_rating: number;
    weather: string;
    traffic: string;
    vehicle: string;
    area: string;
    category: string;
    distance_km: number;
    store_latitude: number;
    store_longitude: number;
    drop_latitude: number;
    drop_longitude: number;
    order_hour: number;
    order_day_of_week: number;
  };
}

export const SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    id: "ideal",
    name: "Skenario Ideal",
    badge: "Low Risk",
    badgeColor: "bg-emerald-100 text-emerald-800 border-emerald-200",
    description: "Kurir rating 4.9, cuaca Sunny, lalu lintas Low, jarak dekat (3.1 km)",
    locationMode: "coordinates",
    values: {
      agent_age: 26,
      agent_rating: 4.9,
      weather: "Sunny",
      traffic: "Low",
      vehicle: "scooter",
      area: "Urban",
      category: "Electronics",
      distance_km: 3.1,
      store_latitude: 12.9142,
      store_longitude: 77.6784,
      drop_latitude: 12.9342,
      drop_longitude: 77.6984,
      order_hour: 10,
      order_day_of_week: 1,
    },
  },
  {
    id: "high_risk_fog_jam",
    name: "High Risk: Fog + Jam",
    badge: "Critical >95%",
    badgeColor: "bg-rose-100 text-rose-800 border-rose-200",
    description: "Metropolitan, Fog + Jam, jam sibuk 20:00, rating 4.0, jarak 17.1 km",
    locationMode: "coordinates",
    values: {
      agent_age: 36,
      agent_rating: 4.0,
      weather: "Fog",
      traffic: "Jam",
      vehicle: "motorcycle",
      area: "Metropolitan",
      category: "Electronics",
      distance_km: 17.1,
      store_latitude: 12.913,
      store_longitude: 77.6832,
      drop_latitude: 13.023,
      drop_longitude: 77.7932,
      order_hour: 20,
      order_day_of_week: 2,
    },
  },
  {
    id: "semi_urban",
    name: "Zona Semi-Urban",
    badge: "SLA Khusus",
    badgeColor: "bg-amber-100 text-amber-800 border-amber-200",
    description: "Semi-Urban, Cloudy + High, jam 19:00, jarak 15.1 km (Opsi Amazon Locker)",
    locationMode: "coordinates",
    values: {
      agent_age: 31,
      agent_rating: 4.6,
      weather: "Cloudy",
      traffic: "High",
      vehicle: "motorcycle",
      area: "Semi-Urban",
      category: "Clothing",
      distance_km: 15.1,
      store_latitude: 22.745,
      store_longitude: 75.8924,
      drop_latitude: 22.845,
      drop_longitude: 75.9924,
      order_hour: 19,
      order_day_of_week: 3,
    },
  },
  {
    id: "grocery_express",
    name: "Grocery Express",
    badge: "SLA >33 mnt",
    badgeColor: "bg-sky-100 text-sky-800 border-sky-200",
    description: "Layanan segar cepat (Grocery), Stormy + Medium, jarak 11.5 km",
    locationMode: "distance",
    values: {
      agent_age: 32,
      agent_rating: 4.3,
      weather: "Stormy",
      traffic: "Medium",
      vehicle: "motorcycle",
      area: "Metropolitan",
      category: "Grocery",
      distance_km: 11.5,
      store_latitude: 13.0224,
      store_longitude: 80.2424,
      drop_latitude: 13.095,
      drop_longitude: 80.315,
      order_hour: 19,
      order_day_of_week: 4,
    },
  },
];

export interface CityCoordPreset {
  name: string;
  storeLat: number;
  storeLon: number;
  dropLat: number;
  dropLon: number;
  approxKm: string;
}

export const CITY_COORDINATE_PRESETS: CityCoordPreset[] = [
  { name: "Bangalore (Dekat ~3.1 km)", storeLat: 12.9142, storeLon: 77.6784, dropLat: 12.9342, dropLon: 77.6984, approxKm: "3.1 km" },
  { name: "Bangalore (Jauh ~17.1 km)", storeLat: 12.9130, storeLon: 77.6832, dropLat: 13.0230, dropLon: 77.7932, approxKm: "17.1 km" },
  { name: "Mumbai (Menengah ~9.2 km)", storeLat: 19.0760, storeLon: 72.8777, dropLat: 19.1360, dropLon: 72.9377, approxKm: "9.2 km" },
  { name: "Jaipur (Jauh ~15.1 km)", storeLat: 26.9023, storeLon: 75.7943, dropLat: 27.0023, dropLon: 75.8943, approxKm: "15.0 km" },
  { name: "Chennai (Menengah ~7.8 km)", storeLat: 12.9728, storeLon: 80.2500, dropLat: 13.0228, dropLon: 80.3000, approxKm: "7.8 km" },
];

export const WEATHERS = ["Sunny", "Cloudy", "Fog", "Stormy", "Sandstorms", "Windy"];
export const TRAFFICS = ["Low", "Medium", "High", "Jam"];
export const VEHICLES = ["motorcycle", "scooter", "van"];
export const AREAS = ["Metropolitan", "Urban", "Semi-Urban", "Other"];
export const CATEGORIES = [
  "Electronics", "Clothing", "Sports", "Cosmetics", "Toys", "Snacks",
  "Shoes", "Apparel", "Jewelry", "Outdoors", "Grocery", "Books",
  "Kitchen", "Home", "Pet Supplies", "Skincare",
];
export const DAYS = [
  { value: 0, label: "Senin" },
  { value: 1, label: "Selasa" },
  { value: 2, label: "Rabu" },
  { value: 3, label: "Kamis" },
  { value: 4, label: "Jumat" },
  { value: 5, label: "Sabtu" },
  { value: 6, label: "Minggu" },
];

export function calcHaversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (Math.abs(deg) * Math.PI) / 180;
  const rLat1 = toRad(lat1);
  const rLon1 = toRad(lon1);
  const rLat2 = toRad(lat2);
  const rLon2 = toRad(lon2);
  const dLat = rLat2 - rLat1;
  const dLon = rLon2 - rLon1;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(Math.max(0, a))));
}

// Local fallback analytics matching verified notebook outputs (43,594 clean rows)
export const VERIFIED_ANALYTICS = {
  dataset_summary: {
    raw_rows: 43739,
    clean_rows: 43594,
    train_rows: 34875,
    test_rows: 8719,
    delayed_rate_pct: 24.5,
    best_model: "Random Forest (Tuned)",
    optimal_threshold: 0.64,
    test_accuracy: 90.11,
    test_f1: 0.8104,
    test_roc_auc: 0.9625,
    test_pr_auc: 0.8879,
    test_recall: 86.24,
    test_precision: 76.43,
    gap_f1: 0.0188,
  },
  pareto_tiers: [
    { tier: "Low Risk (<30%)", orders: 21438, order_share_pct: 61.47, delay_rate_pct: 1.45, delay_share_pct: 3.63 },
    { tier: "Medium Risk (30-65%)", orders: 3981, order_share_pct: 11.42, delay_rate_pct: 21.65, delay_share_pct: 10.09 },
    { tier: "High Risk (>65%)", orders: 9456, order_share_pct: 27.11, delay_rate_pct: 77.95, delay_share_pct: 86.28 },
  ],
  raw_vs_final: [
    { metric: "Accuracy", raw_global: 86.75, raw_same_target: 87.4, final_optimal: 90.11 },
    { metric: "Precision", raw_global: 75.91, raw_same_target: 75.96, final_optimal: 76.43 },
    { metric: "Recall", raw_global: 67.28, raw_same_target: 71.02, final_optimal: 86.24 },
    { metric: "F1-Score", raw_global: 71.33, raw_same_target: 73.41, final_optimal: 81.04 },
    { metric: "ROC-AUC", raw_global: 91.88, raw_same_target: 93.27, final_optimal: 96.25 },
    { metric: "PR-AUC", raw_global: 77.86, raw_same_target: 80.03, final_optimal: 88.79 },
  ],
  feature_importance: [
    { feature: "Agent_Rating", importance: 0.1809, type: "Controllable" },
    { feature: "Distance_km", importance: 0.141, type: "Controllable" },
    { feature: "Traffic", importance: 0.1185, type: "Uncontrollable" },
    { feature: "Weather", importance: 0.1101, type: "Uncontrollable" },
    { feature: "Agent_Age", importance: 0.0619, type: "Diagnostic (Responsible AI)" },
    { feature: "Vehicle", importance: 0.0378, type: "Controllable" },
    { feature: "Weather_Traffic", importance: 0.011, type: "Uncontrollable" },
  ],
  area_distribution: [
    { area: "Metropolitan", orders: 26090, delay_rate_pct: 27.42, delay_share_pct: 83.74 },
    { area: "Urban", orders: 7759, delay_rate_pct: 14.86, delay_share_pct: 13.5 },
    { area: "Semi-Urban", orders: 123, delay_rate_pct: 100.0, delay_share_pct: 1.44 },
    { area: "Other", orders: 903, delay_rate_pct: 12.51, delay_share_pct: 1.32 },
  ],
  vehicle_confounding: [
    { vehicle: "motorcycle", orders: 20385, delay_rate_pct: 28.53, low_rating_pct: 20.58, semi_urban_pct: 0.55 },
    { vehicle: "scooter", orders: 11682, delay_rate_pct: 18.87, low_rating_pct: 15.08, semi_urban_pct: 0.08 },
    { vehicle: "van", orders: 2808, delay_rate_pct: 18.66, low_rating_pct: 15.24, semi_urban_pct: 0.07 },
  ],
  cost_policies: [
    { mode: "Customer-First / Prime (0.45)", threshold: 0.45, recall: 91.34, precision: 70.26, f1: 79.42, alert_vol: 31.85, missed_fn: 185, error_cost: 2306 },
    { mode: "Default Classifier (0.50)", threshold: 0.5, recall: 89.61, precision: 72.94, f1: 80.42, alert_vol: 30.1, missed_fn: 222, error_cost: 2486 },
    { mode: "Balanced Ops / F1-Opt (0.64)", threshold: 0.64, recall: 86.24, precision: 76.43, f1: 81.04, alert_vol: 27.64, missed_fn: 294, error_cost: 2920 },
    { mode: "Precision-First / Limited (0.78)", threshold: 0.78, recall: 78.04, precision: 82.52, f1: 80.22, alert_vol: 23.17, missed_fn: 469, error_cost: 4105 },
  ],
};
