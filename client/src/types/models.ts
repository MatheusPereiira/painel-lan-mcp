export interface LocalNetworkInfo {
  interfaceName: string;
  ip: string;
  netmask: string;
  cidr: string;
  subnetPrefix: string;
  mac: string;
  gateway: string;
}

export interface HealthStatus {
  ok: boolean;
  mode: 'mcp' | 'demo' | 'offline';
  toolCount: number;
  canCapture: boolean;
  captureAdvertised?: boolean;
  captureError?: string | null;
  activeRadarAvailable?: boolean;
  localNetwork?: LocalNetworkInfo;
  detail?: string;
}

export interface NetworkInterfaceOption {
  id: string;
  label: string;
}

export interface OpenPortInfo {
  port: number;
  service: string;
  rttMs?: number;
  banner?: string;
}

export interface RadarHost {
  ip: string;
  mac: string;
  vendor: string;
  isRandomizedMac?: boolean;
  isLocalHost?: boolean;
  isGateway?: boolean;
  category: 'router' | 'pc' | 'mobile';
  risk: 'critical' | 'high' | 'medium' | 'low';
  role: string;
  openPorts: OpenPortInfo[];
  displayFilter: string;
  packets?: number;
}

export interface FindingEvidence {
  frame?: string | number;
  frame_number?: string | number;
  frame_numbers?: (string | number)[];
  frames?: string;
  filter?: string;
  description?: string;
  value?: string;
  src_ip?: string;
  source?: string;
  dst_ip?: string;
  destination?: string;
  protocol?: string;
}

export interface Finding {
  id: string;
  title: string;
  category: string;
  label?: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'informational';
  confidence: 'confirmed' | 'candidate' | 'unresolved';
  evidence: FindingEvidence[] | Record<string, unknown>;
  reproduce: string;
  displayFilter: string;
  mitreAttack: string[];
  impact?: string;
  mitigation?: string[];
  analystVerdict?: 'confirmed' | 'candidate' | 'unresolved' | 'benign';
  raw?: Record<string, unknown>;
}

export interface ProtocolMetric {
  name: string;
  frames: number;
  bytes: number;
  depth: number;
  percentage: number;
}

export interface TrafficBucket {
  key: {
    time_bucket_start: number;
    time_bucket_end: number | null;
  };
  count: number;
  bytes: number;
}

export interface AnalysisResult {
  generatedAt: string;
  source: string;
  pcapFile?: string;
  captureFilename?: string;
  opened: unknown;
  overview: unknown;
  protocols: unknown;
  protocolHierarchy?: ProtocolMetric[];
  endpoints: Array<{ key?: Record<string, string>; count?: number; bytes?: number }>;
  conversations: Array<{ key?: Record<string, string>; count?: number; bytes?: number }>;
  traffic: TrafficBucket[];
  findings: Finding[];
  radarHosts?: RadarHost[] | null;
  coverage: Array<{
    tool: string;
    label: string;
    ok: boolean;
    skipped: boolean;
    error?: string | null;
  }>;
}

export interface CaptureJob {
  id: string;
  name: string;
  bytes?: number | null;
  origin: 'upload' | 'live' | 'monitor' | 'radar';
  status: 'queued' | 'running' | 'complete' | 'failed';
  progress: number;
  stage: string;
  error?: string;
  updatedAt: string;
  createdAt: string;
  completedAt?: string;
  capture?: {
    interface?: string;
    durationSeconds?: number;
    captureFilter?: string;
  };
  result?: AnalysisResult;
}

export interface PacketRow {
  number: number;
  time: string;
  source: string;
  destination: string;
  protocol: string;
  length: number;
  info: string;
}

export interface SavedCaptureFile {
  filename: string;
  bytes: number;
  updatedAt: string;
}
