export const ROLES = ['citizen', 'administrator', 'field_worker'] as const;
export type UserRole = (typeof ROLES)[number];

export const COMPLAINT_STATUSES = [
  'submitted', 'under_review', 'verified', 'assigned', 'in_progress',
  'pending_verification', 'resolved', 'duplicate_linked', 'rejected', 'blocked', 'reopened',
] as const;
export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];

export const ISSUE_CATEGORIES = [
  'road_damage', 'water_leakage', 'garbage_accumulation', 'streetlight_malfunction',
  'drainage_issue', 'sewage_problem', 'public_infrastructure_damage', 'other',
] as const;
export type IssueCategory = (typeof ISSUE_CATEGORIES)[number];

export type Point = { type: 'Point'; coordinates: [number, number] };

export function priorityLevel(score: number): 'low' | 'medium' | 'high' | 'critical' {
  if (score >= 80) return 'critical';
  if (score >= 60) return 'high';
  if (score >= 30) return 'medium';
  return 'low';
}

export function calculatePriority(input: {
  severity: number;
  safetyImpact: number;
  infrastructureImpact: number;
  verifiedReports: number;
  ageHours: number;
  category: IssueCategory;
}): { score: number; level: 'low' | 'medium' | 'high' | 'critical'; breakdown: Record<string, number> } {
  const severity = Math.max(0, Math.min(5, input.severity)) * 8;
  const safety = Math.max(0, Math.min(5, input.safetyImpact)) * 5;
  const infrastructure = Math.max(0, Math.min(5, input.infrastructureImpact)) * 3;
  const relatedReports = Math.min(Math.max(input.verifiedReports, 0), 10) * 1.5;
  const age = Math.min(Math.max(input.ageHours, 0) / 24, 14) * 0.75;
  const category = input.category === 'road_damage' || input.category === 'sewage_problem' ? 5 : 0;
  const score = Math.round(Math.min(100, severity + safety + infrastructure + relatedReports + age + category));
  return { score, level: priorityLevel(score), breakdown: { severity, safety, infrastructure, relatedReports, age, category } };
}

export const ALLOWED_TRANSITIONS: Record<ComplaintStatus, ComplaintStatus[]> = {
  submitted: ['under_review', 'rejected'],
  under_review: ['verified', 'rejected', 'duplicate_linked'],
  verified: ['assigned', 'under_review', 'rejected', 'duplicate_linked'],
  assigned: ['in_progress', 'blocked', 'verified'],
  in_progress: ['pending_verification', 'blocked', 'assigned'],
  pending_verification: ['resolved', 'in_progress', 'reopened'],
  resolved: ['reopened'],
  duplicate_linked: ['under_review'],
  rejected: ['under_review'],
  blocked: ['assigned', 'in_progress', 'rejected'],
  reopened: ['under_review', 'verified', 'assigned'],
};

export function canTransition(from: ComplaintStatus, to: ComplaintStatus): boolean {
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export type DuplicateMatchInput = {
  distanceMeters: number;
  radiusMeters: number;
  daysApart: number;
  semanticSimilarity: number;
  sameCategory: boolean;
  imageSimilarity: number | null;
};

export function scoreDuplicateMatch(input: DuplicateMatchInput): {
  score: number;
  eligible: boolean;
  factors: Record<string, number | boolean | null>;
} {
  const clamp = (value: number) => Math.max(0, Math.min(1, value));
  const proximity = input.radiusMeters > 0 ? clamp(1 - input.distanceMeters / input.radiusMeters) : 0;
  const recency = clamp(1 - Math.max(0, input.daysApart) / 90);
  const semantic = clamp(input.semanticSimilarity);
  const image = input.imageSimilarity === null ? null : clamp(input.imageSimilarity);
  const score = image === null
    ? 0.33 * proximity + 0.38 * semantic + 0.12 * Number(input.sameCategory) + 0.17 * recency
    : 0.28 * proximity + 0.34 * semantic + 0.11 * Number(input.sameCategory) + 0.12 * image + 0.15 * recency;
  const roundedScore = Math.round(clamp(score) * 100);
  const factors = {
    distanceMeters: Math.round(input.distanceMeters),
    proximity: round3(proximity),
    semanticSimilarity: round3(semantic),
    sameCategory: input.sameCategory,
    imageSimilarity: image === null ? null : round3(image),
    daysApart: round3(Math.max(0, input.daysApart)),
    timeSimilarity: round3(recency),
  };
  return {
    score: roundedScore,
    eligible: roundedScore >= 45 && semantic >= 0.35 && proximity > 0 && recency > 0,
    factors,
  };
}

export function scoreWorkerRecommendation(input: {
  departmentMatch: boolean;
  specializationMatch: boolean;
  workload: number;
  capacity: number;
  availability: 'available' | 'busy' | 'unavailable';
}): { score: number; factors: Record<string, number | boolean | string> } {
  const capacity = Math.max(1, input.capacity);
  const workload = Math.max(0, input.workload);
  const workloadScore = Math.max(0, 1 - workload / capacity);
  const availabilityScore = input.availability === 'available' ? 1 : input.availability === 'busy' ? 0.5 : 0;
  const score = Math.round(100 * (
    0.42 * Number(input.departmentMatch) +
    0.28 * Number(input.specializationMatch) +
    0.2 * workloadScore +
    0.1 * availabilityScore
  ));
  return {
    score,
    factors: {
      departmentMatch: input.departmentMatch,
      specializationMatch: input.specializationMatch,
      activeWorkload: workload,
      workloadCapacity: capacity,
      workloadScore: round3(workloadScore),
      availability: input.availability,
      availabilityScore,
    },
  };
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}
