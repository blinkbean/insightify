/** A chart spec. Field names must come from profile_data. Extra options are chart-specific. */
export interface ChartSpec {
  chart: string;
  x?: string | string[];
  y?: string | string[];
  color?: string;
  facet?: string;
  title?: string;
  subtitle?: string;
  autoSubtitle?: boolean;
  autoTopN?: boolean;
  annotatePeak?: boolean;
  annotateValley?: boolean;
  annotateOutliers?: boolean;
  trendline?: 'mean' | 'linear';
  yMin?: number;
  yMax?: number;
  [key: string]: unknown;
}

export interface RefineChange {
  field: string;
  from: unknown;
  to: unknown;
  reason: string;
}

export interface RefineResult {
  spec: ChartSpec;
  changes: RefineChange[];
  notes?: string;
}

/**
 * Apply a natural-language instruction to a spec deterministically.
 * Returns the new spec and a change list. No data is needed.
 */
export declare function refine(spec: ChartSpec, instruction: string): RefineResult;
