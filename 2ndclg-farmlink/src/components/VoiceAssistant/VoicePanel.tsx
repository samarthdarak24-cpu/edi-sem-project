import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bot,
  BrainCircuit,
  Loader2,
  Mic,
  MicOff,
  Send,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { VoiceButton } from "./VoiceButton";
import { Transcript } from "./Transcript";
import { httpAI, getAuthToken } from "../../system/http";
import { useVoiceAgent } from "../../hooks/useVoiceAgent";
import { executeUIAction, navigateToPath } from "../VoiceControlledUI/navigationTools";

interface ChatMessage {
  role: "user" | "ai";
  text: string;
  timestamp: number;
}

function speak(text: string): Promise<void> {
  return new Promise((resolve) => {
    if (!("speechSynthesis" in window)) {
      resolve();
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "hi-IN";
    utter.rate = 0.95;
    utter.onend = () => resolve();
    utter.onerror = () => resolve();
    window.speechSynthesis.speak(utter);
  });
}

export const VoicePanel: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [textBusy, setTextBusy] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [speechSupported] = useState(() => !!navigator.mediaDevices?.getUserMedia);
  const [ttsSupported] = useState(() => "speechSynthesis" in window);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const voice = useVoiceAgent();

  const listening = voice.state === "listening";
  const processing = voice.state === "processing";
  const speaking = voice.state === "speaking";
  const voiceActive = listening || processing || speaking;
  const busy = textBusy || processing || speaking;
  const statusLabel =
    voice.state === "idle" ? "Ready" :
    voice.state === "listening" ? "Listening" :
    voice.state === "processing" ? "Processing" :
    voice.state === "speaking" ? "Speaking" : "Error";

  const transcriptMessages: ChatMessage[] = voice.transcript.map((m) => ({
    role: m.role === "assistant" ? "ai" : "user",
    text: m.text,
    timestamp: m.timestamp,
  }));
  const allMessages = [...messages, ...transcriptMessages];

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [allMessages.length, textBusy, voice.error]);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 200);
  }, [open]);

  useEffect(() => {
    const handler = (e: Event) => {
      const action = (e as CustomEvent).detail;
      if (action) executeUIAction(action);
    };
    window.addEventListener("saathi-ui-action", handler);
    return () => window.removeEventListener("saathi-ui-action", handler);
  }, []);

  const sendMessage = useCallback(async (text?: string) => {
    const userText = (text || input).trim();
    if (!userText || textBusy) return;
    setInput("");
    const history = messages.map((m) => ({
      role: m.role === "ai" ? "assistant" : "user",
      text: m.text,
    }));
    setMessages((m) => [...m, { role: "user", text: userText, timestamp: Date.now() }]);
    setTextBusy(true);
    try {
      const r = await httpAI.assistant(userText, "en", history);
      if (r.success) {
        const aiText =
          r.data?.reply ||
          "I can help with crops, prices, orders, schemes, listings, and marketplace workflows.";
        setMessages((m) => [...m, { role: "ai", text: aiText, timestamp: Date.now() }]);
        if (ttsEnabled && ttsSupported) speak(aiText);
        // The assistant can steer the app (e.g. "show my orders") via navigateTo.
        const nav = r.data?.navigateTo;
        if (nav) setTimeout(() => navigateToPath(nav), 700);
      } else {
        setMessages((m) => [...m, {
          role: "ai",
          text: r.message || "Text assistant is unavailable. Please check the backend server.",
          timestamp: Date.now(),
        }]);
      }
    } catch {
      setMessages((m) => [...m, {
        role: "ai",
        text: "Network error. Please check your connection and try again.",
        timestamp: Date.now(),
      }]);
    } finally {
      setTextBusy(false);
    }
  }, [input, textBusy, ttsEnabled, ttsSupported, messages]);

  const toggleVoice = useCallback(() => {
    if (!speechSupported) return;
    voice.toggle();
  }, [speechSupported, voice]);

  const stopAll = useCallback(() => {
    voice.stop();
    if (ttsSupported) window.speechSynthesis.cancel();
  }, [ttsSupported, voice]);

  const clearChat = useCallback(() => {
    setMessages([]);
    voice.clearTranscript();
    if (ttsSupported) window.speechSynthesis.cancel();
  }, [ttsSupported, voice]);

  const suggestions = [
    "What is today's onion price?",
    "Show my orders",
    "Show available tomato listings",
    "What schemes am I eligible for?",
  ];

  if (!open) {
    return (
      <div className="fixed bottom-6 right-6 z-[60]">
        <VoiceButton onClick={() => setOpen(true)} />
      </div>
    );
  }

  return (
    <div className="fixed bottom-6 right-6 z-[60] flex flex-col items-end gap-3">
      <div className="w-96 max-w-[calc(100vw-2rem)] max-h-[80vh] rounded-3xl border border-border bg-white/95 shadow-2xl overflow-hidden flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border bg-gradient-to-r from-[#1c3a28] to-[#2d5a3d] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center shrink-0">
              <BrainCircuit className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <span className="text-sm font-bold text-white">Farmilink Saathi</span>
              <div className="text-[10px] text-white/75 flex items-center gap-1.5 truncate">
                <span className={`inline-block h-1.5 w-1.5 rounded-full ${voice.state === "error" ? "bg-red-300" : "bg-[#9CCB45] animate-pulse"}`} />
                {statusLabel} - Hindi/Marathi/English
                {!getAuthToken() && " - Guest"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {ttsSupported && (
              <button
                onClick={() => {
                  setTtsEnabled((v) => !v);
                  if (ttsEnabled) window.speechSynthesis.cancel();
                }}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
                title={ttsEnabled ? "Mute text fallback speech" : "Enable text fallback speech"}
              >
                {ttsEnabled ? <Volume2 className="w-3.5 h-3.5 text-white" /> : <VolumeX className="w-3.5 h-3.5 text-white/60" />}
              </button>
            )}
            {voiceActive && (
              <button
                onClick={stopAll}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
                title="Stop voice session"
              >
                <Square className="w-3.5 h-3.5 text-white" />
              </button>
            )}
            <button
              onClick={clearChat}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
              title="Clear conversation"
            >
              <Trash2 className="w-3.5 h-3.5 text-white" />
            </button>
            <button
              onClick={() => {
                setOpen(false);
                stopAll();
              }}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
              title="Close"
            >
              <X className="w-4 h-4 text-white" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-0">
          {allMessages.length === 0 && (
            <div className="text-center py-6">
              <div className="w-14 h-14 rounded-full bg-[#1c3a28]/10 flex items-center justify-center mx-auto mb-3">
                <BrainCircuit className="w-7 h-7 text-[#1c3a28]/40" />
              </div>
              <p className="text-sm font-medium text-foreground-secondary">
                Namaste. I am your Farmilink AI assistant.
              </p>
              <p className="text-xs text-foreground-muted mt-1 px-4">
                Use voice for real-time help, or type if your microphone is unavailable.
              </p>
              <div className="mt-4 space-y-2 text-left">
                {suggestions.map((q) => (
                  <button
                    key={q}
                    onClick={() => sendMessage(q)}
                    className="w-full text-left px-3 py-2.5 rounded-xl bg-[#f0f4f0] hover:bg-[#e0ebe2] text-xs text-foreground transition-colors border border-transparent hover:border-[#d0ddd2]"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          <Transcript messages={allMessages} />

          {busy && (
            <div className="flex justify-start">
              <div className="flex items-start gap-2">
                <div className="w-6 h-6 rounded-full bg-[#1c3a28] flex items-center justify-center shrink-0 mt-0.5">
                  <Bot className="w-3.5 h-3.5 text-white" />
                </div>
                <div className="bg-[#f5f8f5] border border-[#e0ebe2] rounded-2xl rounded-bl-md px-4 py-2.5">
                  <div className="flex items-center gap-2 text-xs text-foreground-muted">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    {statusLabel}...
                  </div>
                </div>
              </div>
            </div>
          )}

          {voice.error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {voice.error}
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        <div className="p-3 border-t border-border bg-[#fafcfb] shrink-0">
          <div className="flex gap-2 items-center">
            <button
              onClick={toggleVoice}
              disabled={!speechSupported || textBusy}
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-all duration-200 shrink-0 ${
                voiceActive
                  ? "bg-red-500 hover:bg-red-600 animate-pulse shadow-lg shadow-red-200"
                  : "bg-[#1c3a28]/10 hover:bg-[#1c3a28]/20 text-[#1c3a28]"
              } disabled:opacity-40`}
              title={voiceActive ? "Stop voice" : "Start real-time voice"}
            >
              {voiceActive ? <MicOff className="w-4 h-4 text-white" /> : <Mic className="w-4 h-4" />}
            </button>
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && sendMessage()}
              placeholder={voiceActive ? `${statusLabel}...` : "Ask about crops, prices, orders..."}
              className={`flex-1 h-10 px-4 rounded-full border bg-white text-sm focus:outline-none transition-colors ${
                voiceActive ? "border-red-300 focus:border-red-400" : "border-border focus:border-[#1c3a28]"
              }`}
            />
            <button
              onClick={() => sendMessage()}
              disabled={textBusy || !input.trim()}
              className="w-10 h-10 rounded-full bg-[#1c3a28] hover:bg-[#2d5a3d] disabled:bg-gray-300 flex items-center justify-center transition-colors shrink-0"
              title="Send text"
            >
              <Send className="w-4 h-4 text-white" />
            </button>
          </div>
          <div className="text-[10px] text-center text-foreground-muted mt-1.5">
            {speechSupported
              ? "Voice supports Hindi, Marathi, English and Hinglish. Text remains available anytime."
              : "Microphone is unavailable in this browser. Text chat is ready."}
          </div>
        </div>
      </div>

      <VoiceButton onClick={() => setOpen(false)} />
    </div>
  );
};
