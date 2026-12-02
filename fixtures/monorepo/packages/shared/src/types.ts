export type ChangeOutcome = 'narrowed' | 'full' | 'no-changes';

export type BadgeTone = 'neutral' | 'info' | 'warning';

export interface PackageSummary {
  name: string;
  selected: boolean;
  reason: string;
}

export const CONSUMER_BADGE_PREFIX = 'suite';

export function normalizePackageId(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9._/-]+/g, '-');
}

export function formatImpactLabel(packageName: string, suiteCount: number): string {
  const normalized = normalizePackageId(packageName);
  const noun = suiteCount === 1 ? 'suite' : 'suites';
  return `${normalized} (${suiteCount} ${noun})`;
}

export function formatConsumerBadge(packageName: string, direct: boolean): string {
  const normalized = normalizePackageId(packageName);
  const role = direct ? 'direct' : 'consumer';
  return `${CONSUMER_BADGE_PREFIX}:${normalized}:${role}`;
}

export function outcomeTone(outcome: ChangeOutcome): BadgeTone {
  if (outcome === 'full') {
    return 'warning';
  }
  if (outcome === 'narrowed') {
    return 'info';
  }
  return 'neutral';
}
