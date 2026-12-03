export type SessionStatus =
  | "CREATED"
  | "PRECHECK"
  | "CODING"
  | "SUBMITTED"
  | "PROCESSING"
  | "COMPLETED"
  | "PARTIAL_READY"
  | "EXPIRED"
  | "ABORTED";

export type HumanDecision = "PENDING" | "PASS" | "HOLD" | "REJECT";
export type TargetLevel = "mid" | "senior" | "staff";

export type RecommendationLevel =
  | "STRONG_YES"
  | "YES"
  | "NEEDS_REVIEW"
  | "NO"
  | "MANUAL_ONLY";

export type LlmProviderProtocol = "openai_compatible" | "anthropic" | "gemini";

export interface LlmConfig {
  enabled: boolean;
  protocol: LlmProviderProtocol;
  presetId: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  visionModel: string;
  enableVisionAnalysis: boolean;
  temperature: number;
}

export interface ChecklistItem {
  id: string;
  label: string;
  required: boolean;
}

export interface ProblemRecord {
  id: string;
  slug: string;
  title: string;
  summary: string;
  description_md: string;
  hidden_rubric: string;
  checklist_json: string;
  duration_minutes: number;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface ProblemSnapshot {
  id: string;
  slug: string;
  title: string;
  summary: string;
  description_md: string;
  hidden_rubric?: string;
  checklist: ChecklistItem[];
  duration_minutes: number;
}

export interface CandidateProblemView {
  id: string;
  slug: string;
  title: string;
  summary: string;
  description_md: string;
  checklist: ChecklistItem[];
  duration_minutes: number;
}

export interface InterviewSessionRecord {
  id: string;
  problem_id: string;
  problem_snapshot_json: string;
  candidate_name: string;
  candidate_role: string;
  candidate_email: string;
  target_level: TargetLevel;
  invite_token_hash: string;
  invite_expires_at: string;
  invite_redeemed_at: string | null;
  candidate_cookie_hash: string | null;
  status: SessionStatus;
  duration_minutes: number;
  started_at: string | null;
  deadline_at: string | null;
  submitted_at: string | null;
  completed_at: string | null;
  consent_accepted_at: string | null;
  has_microphone: number;
  retention_expires_at: string | null;
  human_decision: HumanDecision;
  human_notes: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface RecordingSegmentRecord {
  id: string;
  session_id: string;
  seq: number;
  mime_type: string;
  status: "RECORDING" | "UPLOADED" | "PROCESSING" | "READY" | "FAILED" | "DELETED";
  start_offset_ms: number;
  duration_ms: number;
  chunk_count: number;
  total_bytes: number;
  merged_key: string | null;
  error_message: string | null;
  started_at: string;
  ended_at: string | null;
  created_at: string;
}

export interface RecordingSnapshotRecord {
  id: string;
  session_id: string;
  offset_ms: number;
  object_key: string;
  size_bytes: number;
  width: number;
  height: number;
  created_at: string;
}

export interface SubmissionFileEntry {
  path: string;
  size: number;
  isText: boolean;
  language: string;
}

export interface SubmissionRecord {
  id: string;
  session_id: string;
  filename: string;
  archive_key: string;
  size_bytes: number;
  file_count: number;
  file_manifest_json: string;
  candidate_notes: string;
  created_at: string;
}

export interface BehaviorEventRecord {
  id: string;
  session_id: string;
  event_type: string;
  offset_ms: number;
  payload_json: string;
  occurred_at: string;
}

export interface TimelineBookmark {
  offset_ms: number;
  label: string;
  category: "milestone" | "ai_collab" | "demo" | "warning" | "upload";
  detail: string;
}

export interface RedFlagItem {
  code: string;
  severity: "high" | "medium" | "low";
  title: string;
  detail: string;
  offset_ms?: number;
}

export interface DataIntegrityReport {
  confidence: "HIGH" | "MEDIUM" | "LOW";
  impactedJudgment: boolean;
  impactStatement: string;
  elapsedDurationMs: number;
  recordedVideoMs: number;
  videoCoveragePct: number;
  readySegmentCount: number;
  failedSegmentCount: number;
  snapshotCount: number;
  hasCodeSubmission: boolean;
  codeFileCount: number;
  hasMicrophone: boolean;
  missingSignals: string[];
  availableSignals: string[];
}

export interface EvaluationReportRecord {
  id: string;
  session_id: string;
  status: "PENDING" | "RUNNING" | "READY" | "PARTIAL" | "FAILED";
  mode: "AI_FULL" | "HEURISTIC_LOCAL";
  recommendation: RecommendationLevel;
  summary: string;
  scores_json: string;
  checklist_json: string;
  timeline_json: string;
  red_flags_json: string;
  transcript_json: string;
  code_review_json: string;
  data_integrity_json: string;
  model_info: string;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}
