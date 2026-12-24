/** Request and response shapes of the FastAPI backend. Used by the web and mobile apps. */

export interface DetectedMarker {
  term: string;
  category: string;
  meaning?: string;
  weight?: number;
  start_pos?: number;
}

export interface BackendAnalysis {
  prediction_label: string;
  prediction_score: number;
  confidence_breakdown: Record<string, number>;
  detected_markers: DetectedMarker[];
  discourse_stance: string;
  cultural_context_notes: string;
}

export interface NarrativeSubmission {
  narrative: string;
  language: string;
  age_band: string;
  gender: string;
  sub_county: string;
  source_org: string;
  label: string;
  consent_given: boolean;
}

export interface SubmitResponse {
  message: string;
  narrative_id: string;
  analysis: BackendAnalysis;
}

export interface NarrativeRecord {
  narrative_id: string;
  narrative: string;
  language: string;
  label: string;
  sub_county: string;
  age_band: string;
  gender: string;
  source_org: string;
  consent_given: boolean;
  date_collected: string;
  prediction_label: string;
  prediction_score: number;
  discourse_stance: string;
  detected_markers: DetectedMarker[];
  cultural_context_notes: string;
  origin: "field" | "unverified" | "generated_sample" | "automated_test";
  is_synthetic: boolean;
}

export interface NarrativeFilters {
  language?: string;
  sub_county?: string;
  category?: string;
  search?: string;
}

export interface StatsResponse {
  total_narratives: number;
  by_language: Record<string, number>;
  by_category: Record<string, number>;
  by_sub_county: Record<string, number>;
  by_stance: Record<string, number>;
  consent_compliance_rate: number;
}

export interface ValidationReport {
  total_evaluated: number;
  accuracy: number;
  macro_f1: number;
  cohens_kappa: number;
  kappa_interpretation?: string;
  /** Keyed by backend label. */
  per_class: Record<
    string,
    { precision: number; recall: number; f1_score: number; support: number }
  >;
  /** Annotated label → predicted label → count. */
  confusion_matrix: Record<string, Record<string, number>>;
}

export interface ConsentLedgerEntry {
  narrative_id: string;
  pseudonymised_token: string;
  consent_given: boolean;
  consent_timestamp: string;
  custodian_cbo: string;
  cryptographic_hash: string;
}

export interface TranslateStatus {
  available: boolean;
  reason?: string | null;
}

export interface HealthResponse {
  status: string;
  service?: string;
  version: string;
  translation?: TranslateStatus;
}

export interface TranslateResponse {
  translated_text?: string;
  translation?: string;
}

export interface TranscribeResponse {
  transcript: string;
  language: string;
  model: string;
}
