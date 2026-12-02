import type { ChangeOutcome, PackageSummary } from '../../shared/src/types.ts';
import {
  formatConsumerBadge,
  formatImpactLabel,
  outcomeTone,
} from '../../shared/src/types.ts';

export interface ImpactResponse {
  headline: string;
  tone: string;
  badges: string[];
  packages: PackageSummary[];
}

export function buildImpactResponse(
  outcome: ChangeOutcome,
  packages: PackageSummary[],
): ImpactResponse {
  const selected = packages.filter((pkg) => pkg.selected);
  const headline = formatImpactLabel(
    selected[0]?.name ?? 'repository',
    selected.length,
  );

  return {
    headline,
    tone: outcomeTone(outcome),
    badges: selected.map((pkg) =>
      formatConsumerBadge(pkg.name, pkg.reason === 'direct'),
    ),
    packages,
  };
}
