import type { ClipAsset, DisclosureReport } from './types.ts';

/**
 * Evaluates realisticPeoplePlacesEvents across assets used in the project to produce
 * an actionable YouTube GenAI disclosure summary.
 */
export function disclosureReport(assets: ClipAsset[]): DisclosureReport {
  if (!Array.isArray(assets) || assets.length === 0) {
    return {
      likelyRequired: 'check',
      reasons: ['No analyzed visual assets provided yet; confirm manually before publishing.'],
      flaggedAssetIds: [],
      note: 'This guidance reflects YouTube altered/synthetic content disclosure guidelines and is not legal advice. Check YouTube Studio before publishing; automatic C2PA labels applied by YouTube cannot be removed.',
    };
  }

  const flagged = assets.filter((a) => a.realisticPeoplePlacesEvents);
  const flaggedAssetIds = flagged.map((a) => a.id);

  if (flaggedAssetIds.length > 0) {
    return {
      likelyRequired: 'yes',
      reasons: [
        `${flaggedAssetIds.length} visual asset(s) contain realistic people, places, or events that viewers could mistake for real footage (${flagged
          .map((a) => a.name || a.id)
          .slice(0, 5)
          .join(', ')}).`,
        'YouTube requires altered/synthetic disclosure when realistic people, altered places, or realistic scenes that did not happen are shown.',
      ],
      flaggedAssetIds,
      note: 'This check is informational only and is not legal advice. Disclosing synthetic content does not limit monetization eligibility. Note that YouTube may also auto-apply an unremovable label if C2PA metadata is detected.',
    };
  }

  return {
    likelyRequired: 'no',
    reasons: [
      'No assets were flagged as containing realistic people, places, or events.',
      'Note: if AI-generated music is the main focus of the video, disclosure is still required manually in YouTube Studio.',
    ],
    flaggedAssetIds: [],
    note: 'This check is informational only and is not legal advice. Confirm your final disclosure setting in YouTube Studio before publishing.',
  };
}
