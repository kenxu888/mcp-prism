export type Locale = "zh" | "en";
export type Severity = "error" | "warning" | "info";
export type AuditCategory = "security" | "compatibility" | "reliability" | "conflicts" | "hygiene";
export type ClientFormat =
  | "claude-desktop" | "claude-code" | "codex-cli" | "cursor" | "vscode" | "windsurf" | "cline"
  | "antigravity" | "gemini-cli" | "opencode" | "zed" | "roo-code" | "trae" | "kiro" | "cherry-studio"
  | "workbuddy" | "qwen-code" | "qoder" | "comate" | "hermes" | "goose" | "kilo-code" | "lm-studio" | "jetbrains-ai";
export type UrlField = "url" | "serverUrl" | "httpUrl" | "baseUrl" | "uri";
export type TransportKind = "stdio" | "http" | "sse" | "unknown";
export type CapabilityDomain = "shell" | "filesystem" | "database" | "network" | "browser" | "git" | "cloud" | "memory" | "other";
export type RiskLevel = "high" | "medium" | "low";
export type TargetPlatform = "auto" | "windows" | "posix";
export type ConfigSyntax = "json" | "jsonc" | "toml" | "yaml";

export interface ClientMetadata {
  id: ClientFormat;
  label: string;
  labelZh: string;
  syntax: "json" | "toml" | "yaml";
  defaultPath: string;
  rootKey: string;
}

export interface McpFileInput {
  path: string;
  content: string;
  format?: ClientFormat;
}

export interface SourceLocation {
  file: string;
  line: number;
}

export interface ParseDiagnostic extends SourceLocation {
  severity: "error" | "warning";
  message: string;
}

export interface ParseResult {
  data: Record<string, unknown>;
  lineMap: Map<string, number>;
  diagnostics: ParseDiagnostic[];
  hasJsoncFeatures: boolean;
}

export interface McpEnvEntry extends SourceLocation {
  key: string;
  value?: string;
  hasValue: boolean;
  usesInterpolation: boolean;
  interpolatedVars: string[];
  isSensitiveKey: boolean;
}

export interface McpHeaderEntry extends SourceLocation {
  key: string;
  value: string;
  usesInterpolation: boolean;
  isSensitiveHeader: boolean;
}

export interface PackageRef {
  manager: "npx" | "uvx" | "docker" | "python" | "node" | "other";
  name: string;
  version?: string;
  isUnpinned: boolean;
  raw: string;
}

export interface NormalizedMcpServer extends SourceLocation {
  id: string;
  name: string;
  client: ClientFormat;
  transport: TransportKind;
  command?: string;
  args: string[];
  cwd?: string;
  usesWindowsCmdWrapper: boolean;
  url?: string;
  urlFieldUsed?: UrlField;
  headers: McpHeaderEntry[];
  envHttpHeaders: Record<string, string>;
  bearerTokenEnvVar?: string;
  env: McpEnvEntry[];
  envVars: string[];
  envFile?: string;
  enabled: boolean;
  autoApprove: string[];
  timeoutSec?: number;
  packageRef?: PackageRef;
  capabilities: CapabilityDomain[];
  riskLevel: RiskLevel;
  locations?: Record<string, SourceLocation>;
}

export interface ServerConflict {
  name: string;
  servers: Array<SourceLocation & { id: string; client: ClientFormat; signature: string }>;
  reason: string;
}

export interface CapabilityOverlap {
  domain: CapabilityDomain;
  serverIds: string[];
  serverNames: string[];
}

export interface NormalizedMcpWorkspace {
  files: Array<{
    path: string;
    format: ClientFormat;
    syntax: ConfigSyntax;
    hasJsoncFeatures: boolean;
    rootKey?: string;
    rootLine?: number;
    serverCount: number;
  }>;
  servers: NormalizedMcpServer[];
  serverConflicts: ServerConflict[];
  capabilityOverlaps: CapabilityOverlap[];
  diagnostics: ParseDiagnostic[];
}

export interface RuleDefinition {
  ruleId: string;
  severity: Severity;
  category: AuditCategory;
  title: string;
  titleZh: string;
  message: string;
  messageZh: string;
  recommendation: string;
  recommendationZh: string;
  penalty: number;
  cap: number;
}

export interface AuditFinding extends Omit<RuleDefinition, "penalty" | "cap"> {
  fixSnippet?: string;
  serverId?: string;
  serverName?: string;
  client?: ClientFormat;
  location: SourceLocation;
}

export interface CategoryScore {
  category: AuditCategory;
  score: number;
  findingCount: number;
}

export type AuditGrade = "A" | "B" | "C" | "D" | "F";
export interface AuditSummary {
  score: number;
  grade: AuditGrade;
  fileCount: number;
  clientCount: number;
  serverCount: number;
  enabledServerCount: number;
  highRiskCount: number;
  conflictCount: number;
  errorCount: number;
  warningCount: number;
  infoCount: number;
  categoryScores: CategoryScore[];
}

export interface TopologyNode {
  id: string;
  kind: "client" | "server" | "capability";
  label: string;
  subtitle?: string;
  layer: 0 | 1 | 2;
  client?: ClientFormat;
  transport?: TransportKind;
  riskLevel?: RiskLevel;
  severity: Severity | "ok";
  findingCount: number;
  hasConflict: boolean;
  domain?: CapabilityDomain;
}

export interface TopologyEdge {
  id: string;
  from: string;
  to: string;
  kind: "configures" | "grants";
  label?: string;
  highRisk?: boolean;
}

export interface McpTopologyGraph {
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  layerCount: number;
}

export interface ConvertOptions {
  platform?: TargetPlatform;
  redactSecrets?: boolean;
  includeDisabled?: boolean;
}

export interface ConversionNote {
  severity: "info" | "warning";
  server?: string;
  message: string;
  messageZh: string;
}

export interface ConversionResult {
  target: ClientFormat;
  syntax: "json" | "toml" | "yaml";
  output: string;
  serverCount: number;
  notes: ConversionNote[];
}

export interface AnalysisReport {
  version: string;
  workspace: NormalizedMcpWorkspace;
  summary: AuditSummary;
  findings: AuditFinding[];
  topology: McpTopologyGraph;
}

export interface AnalyzeOptions {
  ignoreRules?: string[];
  /** Limits returned findings only. Summary and topology include every non-ignored finding. */
  minSeverity?: Severity;
  targetPlatform?: TargetPlatform;
}

export interface FormatOptions {
  locale?: Locale;
}

export interface FormatAuditTextOptions extends FormatOptions {
  color?: boolean;
  minSeverity?: Severity;
}

export interface FormatAuditMarkdownOptions extends FormatOptions {
  includeMermaid?: boolean;
  maxFindings?: number;
}

export interface FieldChange {
  field: string;
  before?: string;
  after?: string;
}

export interface DiffReport {
  addedServers: string[];
  removedServers: string[];
  changedServers: Array<{ serverId: string; changes: FieldChange[] }>;
  beforeScore: number;
  afterScore: number;
  scoreDelta: number;
  newFindings: AuditFinding[];
  resolvedFindings: AuditFinding[];
  newlyAddedHighRisk: string[];
}

export type TemplateCategory = "filesystem" | "developer" | "browser" | "docs" | "web" | "memory" | "database";

export interface McpTemplateDefinition {
  id: string;
  serverName: string;
  name: string;
  nameZh: string;
  description: string;
  descriptionZh: string;
  category: TemplateCategory;
  transport: TransportKind;
  packageName: string;
  pinnedVersion: string;
  capabilities: CapabilityDomain[];
  riskLevel: RiskLevel;
  requiredEnvVars: string[];
  configurableFields?: Array<{
    key: "allowedDir" | "dbPath";
    label: string;
    labelZh: string;
    defaultValue: string;
  }>;
}

export interface TemplateBuildOptions {
  platform?: TargetPlatform;
  redactSecrets?: boolean;
  allowedDir?: string;
  dbPath?: string;
}
