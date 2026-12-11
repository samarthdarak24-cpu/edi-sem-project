import { useCallback, useEffect, useRef, useState } from "react";
import type { VoiceState, TranscriptMessage, VoiceConfig } from "../types/voice";

// Saathi (Pipecat) voice service endpoints. Configurable so the service can run
// on any free port — port 8000 is commonly occupied by other local projects.
//   VITE_SAATHI_URL=http://localhost:8001
const SAATHI_HTTP_URL =
  (import.meta.env.VITE_SAATHI_URL as string | undefined) || "http://localhost:8000";
const SAATHI_WS_URL =
  (import.meta.env.VITE_SAATHI_WS_URL as string | undefined) ||
  SAATHI_HTTP_URL.replace(/^http/, "ws");

const DEFAULT_CONFIG: VoiceConfig = {
  wsUrl: `${SAATHI_WS_URL}/ws/voice`,
  controlWsUrl: `${SAATHI_WS_URL}/ws/control`,
  startUrl: `${SAATHI_HTTP_URL}/api/start`,
  enabled: true,
};

export function useVoiceAgent(config: VoiceConfig = DEFAULT_CONFIG) {
  const [state, setState] = useState<VoiceState>("idle");
  const [transcript, setTranscript] = useState<TranscriptMessage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [enabled, setEnabled] = useState(config.enabled ?? true);

  const voiceClientRef = useRef<any>(null);
  const controlWsRef = useRef<WebSocket | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const sessionIdRef = useRef<string | null>(null);

  const addMessage = useCallback((role: "user" | "assistant", text: string) => {
    setTranscript((prev) => [...prev, { role, text, timestamp: Date.now() }]);
  }, []);

  const mapTransportState = (transportState: string): VoiceState => {
    const s = transportState.toLowerCase();
    if (s.includes("connect") || s.includes("ready")) return "idle";
    if (s.includes("listen") || s.includes("record")) return "listening";
    if (s.includes("speak") || s.includes("play")) return "speaking";
    if (s.includes("error") || s.includes("fail")) return "error";
    return "processing";
  };

  const connectControl = useCallback((controlUrl: string) => new Promise<void>((resolve, reject) => {
    if (controlWsRef.current?.readyState === WebSocket.OPEN) {
      resolve();
      return;
    }
    const ws = new WebSocket(controlUrl);
    ws.onopen = () => {
      console.log("Control WS connected");
      const token = localStorage.getItem("kn_token");
      if (token) {
        ws.send(JSON.stringify({ type: "auth", token }));
      }
      resolve();
    };
    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === "ui_action") {
          window.dispatchEvent(new CustomEvent("saathi-ui-action", { detail: msg }));
        } else if (msg.type === "transcript") {
          addMessage(msg.role, msg.text);
        } else if (msg.type === "status") {
          setState(msg.state as VoiceState);
        } else if (msg.type === "session") {
          sessionIdRef.current = msg.session_id;
        }
      } catch {
        // ignore non-JSON messages
      }
    };
    ws.onclose = () => {
      console.log("Control WS closed");
    };
    ws.onerror = () => reject(new Error("Unable to connect to Saathi control channel"));
    controlWsRef.current = ws;
  }), [addMessage]);

  const sendControlMessage = useCallback((msg: Record<string, any>) => {
    if (controlWsRef.current?.readyState === WebSocket.OPEN) {
      controlWsRef.current.send(JSON.stringify(msg));
    }
  }, []);

  const start = useCallback(async () => {
    if (!enabled) return;
    setError(null);
    setState("listening");
    try {
      setState("processing");
      const startResp = await fetch(config.startUrl || DEFAULT_CONFIG.startUrl!, { method: "POST" });
      if (!startResp.ok) throw new Error("Unable to start Saathi session");
      const startData = await startResp.json();
      sessionIdRef.current = startData.sessionId;
      const wsUrl = startData.wsUrl || config.wsUrl;
      const controlWsUrl = startData.controlWsUrl || config.controlWsUrl;
      await connectControl(controlWsUrl);
      // Request mic permission
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      // Dynamic import of Pipecat client
      const { PipecatClient } = await import("@pipecat-ai/client-js");
      const { WebSocketTransport } = await import("@pipecat-ai/websocket-transport");

      const transport = new WebSocketTransport({
        wsUrl,
        recorderSampleRate: 16000,
        playerSampleRate: 24000,
      });

      const client = new PipecatClient({
        transport,
        enableMic: true,
        enableCam: false,
      });

      client.on("transportStateChanged", (state: string) => {
        setState(mapTransportState(state));
      });

      client.on("botReady", () => {
        setState("idle");
      });

      client.on("botDisconnected", () => {
        setState("idle");
      });

      voiceClientRef.current = client;

      await client.connect({ wsUrl });
    } catch (err: any) {
      console.error("Voice start error:", err);
      const msg = err?.name === "NotAllowedError"
        ? "Microphone permission was denied. You can still use text chat."
        : err.message || "Failed to start voice assistant";
      setError(msg);
      setState("error");
    }
  }, [config.wsUrl, config.controlWsUrl, config.startUrl, enabled, connectControl]);

  const stop = useCallback(async () => {
    try {
      if (voiceClientRef.current) {
        await voiceClientRef.current.disconnect();
        voiceClientRef.current = null;
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }
      sendControlMessage({ type: "interrupt" });
    } catch (err) {
      console.error("Voice stop error:", err);
    } finally {
      setState("idle");
    }
  }, [sendControlMessage]);

  const toggle = useCallback(async () => {
    if (state === "idle" || state === "error") {
      await start();
    } else {
      await stop();
    }
  }, [state, start, stop]);

  const clearTranscript = useCallback(() => {
    setTranscript([]);
  }, []);

  useEffect(() => {
    return () => {
      stop();
    };
  }, [stop]);

  return {
    state,
    transcript,
    error,
    enabled,
    setEnabled,
    start,
    stop,
    toggle,
    clearTranscript,
    sendControlMessage,
  };
}
