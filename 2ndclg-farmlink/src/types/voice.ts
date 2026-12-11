export type VoiceState = "idle" | "listening" | "processing" | "speaking" | "error";

export interface TranscriptMessage {
  role: "user" | "assistant";
  text: string;
  timestamp: number;
}

export interface UIAction {
  type: "navigate" | "fill_field" | "open_modal" | "open_search";
  target?: string;
  field?: string;
  value?: string;
  query?: string;
}

export interface VoiceConfig {
  wsUrl: string;
  controlWsUrl: string;
  startUrl?: string;
  enabled?: boolean;
}
