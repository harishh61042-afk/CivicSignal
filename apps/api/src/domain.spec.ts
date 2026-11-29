import { calculatePriority, canTransition, scoreDuplicateMatch, scoreWorkerRecommendation } from './domain';

describe('priority decision support', () => {
  it('produces a bounded, explainable score and correct band', () => {
    const result = calculatePriority({ severity: 5, safetyImpact: 5, infrastructureImpact: 4, verifiedReports: 2, ageHours: 48, category: 'road_damage' });
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(100);
    expect(result.level).toBe('critical');
    expect(result.breakdown).toHaveProperty('safety');
  });

  it('validates the lifecycle and blocks invalid status jumps', () => {
    expect(canTransition('submitted', 'under_review')).toBe(true);
    expect(canTransition('submitted', 'resolved')).toBe(false);
  });
});

describe('duplicate decision support', () => {
  it('scores a recent nearby semantic match and exposes each signal', () => {
    const result = scoreDuplicateMatch({ distanceMeters: 50, radiusMeters: 1000, daysApart: 2, semanticSimilarity: 0.88, sameCategory: true, imageSimilarity: 0.91 });
    expect(result.eligible).toBe(true);
    expect(result.score).toBeGreaterThanOrEqual(80);
    expect(result.factors).toHaveProperty('timeSimilarity');
    expect(result.factors).toHaveProperty('imageSimilarity', 0.91);
  });

  it('does not suggest far, weakly related or stale reports', () => {
    const far = scoreDuplicateMatch({ distanceMeters: 1000, radiusMeters: 1000, daysApart: 1, semanticSimilarity: 0.9, sameCategory: true, imageSimilarity: null });
    const stale = scoreDuplicateMatch({ distanceMeters: 10, radiusMeters: 1000, daysApart: 91, semanticSimilarity: 0.9, sameCategory: true, imageSimilarity: null });
    const unrelated = scoreDuplicateMatch({ distanceMeters: 10, radiusMeters: 1000, daysApart: 1, semanticSimilarity: 0.2, sameCategory: false, imageSimilarity: null });
    expect(far.eligible).toBe(false);
    expect(stale.eligible).toBe(false);
    expect(unrelated.eligible).toBe(false);
  });
});

describe('worker recommendation decision support', () => {
  it('ranks department/category fit and available capacity without fabricated distance', () => {
    const matching = scoreWorkerRecommendation({ departmentMatch: true, specializationMatch: true, workload: 1, capacity: 8, availability: 'available' });
    const busy = scoreWorkerRecommendation({ departmentMatch: false, specializationMatch: false, workload: 8, capacity: 8, availability: 'busy' });
    expect(matching.score).toBeGreaterThan(busy.score);
    expect(matching.factors).not.toHaveProperty('distanceMeters');
    expect(matching.factors).toHaveProperty('departmentMatch', true);
    expect(matching.factors).toHaveProperty('specializationMatch', true);
  });
});
