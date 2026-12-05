import type { ClipAsset } from './types';

export interface DisclosureReport {
  status: 'yes' | 'check';
  reasons: string[];
  note: string;
}

// Based on YouTube Help "Disclosing use of GenAI content". This is a checklist, not legal advice.
export function disclosureReport(
  assets: ClipAsset[],
  options: { aiMusicIsMainFocus?: boolean } = {}
): DisclosureReport {
  const reasons: string[] = [];
  for (const a of assets) {
    if (a.realisticPeoplePlacesEvents) {
      reasons.push(`${a.id}: realistic people, places, or events were flagged by analysis.`);
    }
  }
  if (options.aiMusicIsMainFocus) {
    reasons.push('AI-generated music is the main focus of the video.');
  }
  return {
    status: reasons.length ? 'yes' : 'check',
    reasons,
    note:
      'Based on the YouTube Help page. Confirm the AI use setting in YouTube Studio before publishing. Labels added automatically (for example, from C2PA metadata) cannot be changed.',
  };
}
