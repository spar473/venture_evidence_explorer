/**
 * Data-tier badge (roadmap 1.3). Every number and chart carries exactly one tier so a
 * screenshot of any view shows whether the data is real, simulated or the user's own.
 *
 * Tiers are about provenance, not quality:
 * - reviewed    : real, and a named human re-opened the source (none are at this stage)
 * - ai_checked  : real, collected and checked by automated tooling; human review pending
 * - simulated   : invented or generated data; never evidence about a real company
 * - your_data   : supplied by the viewer and processed in the browser (not built yet)
 */
export type Tier = "reviewed" | "ai_checked" | "simulated" | "your_data";

export const TIERS: Record<Tier, { label: string; glyph: string; meaning: string }> = {
  reviewed: {
    label: "REAL · reviewed",
    glyph: "●",
    meaning: "Real data. A named reviewer re-opened the cited source.",
  },
  ai_checked: {
    label: "REAL · AI-checked",
    glyph: "●",
    meaning:
      "Real data with a dated public source. Checked by automated tooling; human review pending.",
  },
  simulated: {
    label: "SIMULATED",
    glyph: "◇",
    meaning: "Invented or generated data. It says nothing about any real company.",
  },
  your_data: {
    label: "YOUR DATA",
    glyph: "▣",
    meaning: "Supplied by you and processed only in this browser.",
  },
};

export function TierBadge({ tier, compact = false }: { tier: Tier; compact?: boolean }) {
  const { label, glyph, meaning } = TIERS[tier];
  return (
    <span
      className={`vee-tier vee-tier-${tier}${compact ? " vee-tier-compact" : ""}`}
      data-tier={tier}
      title={meaning}
    >
      <span aria-hidden="true">{glyph}</span> {label}
    </span>
  );
}
