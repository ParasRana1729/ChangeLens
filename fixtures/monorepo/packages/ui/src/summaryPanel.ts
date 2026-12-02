import type { ChangeOutcome } from '../../shared/src/types.ts';
import {
  formatImpactLabel,
  outcomeTone,
} from '../../shared/src/types.ts';
import { renderActionButton } from './button.ts';

export function renderSummaryPanel(
  outcome: ChangeOutcome,
  primaryPackage: string,
  selectedCount: number,
): string {
  const heading = formatImpactLabel(primaryPackage, selectedCount);
  const tone = outcomeTone(outcome);
  const copyButton = renderActionButton({
    label: 'Copy test command',
    action: 'copy',
  });

  return `<section data-tone="${tone}"><h2>${heading}</h2>${copyButton}</section>`;
}
