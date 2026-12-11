import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';
import { SPEECH_LOCALE, t, type Lang } from '../i18n/index.ts';
import { voiceSynthesize, voiceTranscribe } from '../system/api-client';

// The browser Web Speech API is not in TypeScript's DOM lib for all engines,
// so describe the small surface we use locally. No npm dependency needed.
interface SpeechRecognitionAlternative { transcript: string }
interface SpeechRecognitionResult { isFinal: boolean; 0: SpeechRecognitionAlternative }
interface SpeechRecognitionEvent {
  resultIndex: number;
  results: { length: number; [index: number]: SpeechRecognitionResult };
}
interface SpeechRecognitionErrorEvent { error: string }
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => SpeechRecognitionLike;

function getRecognitionCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

// N-09: VOICE_PROVIDER=browser (default) keeps audio on-device via the Web
// Speech API. VOICE_PROVIDER=google sends short clips to the backend adapter
// (which needs GOOGLE_API_KEY). No key is shipped in this repo.
const VOICE_PROVIDER = ((import.meta.env.VITE_VOICE_PROVIDER as string | undefined) || 'browser').toLowerCase();
const REMOTE_PROVIDER = VOICE_PROVIDER === 'google' || VOICE_PROVIDER === 'bhashini';

function recorderSupported(): boolean {
  return typeof navigator !== 'undefined'
    && !!navigator.mediaDevices?.getUserMedia
    && typeof window !== 'undefined'
    && 'MediaRecorder' in window;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || '').split(',')[1] || '');
    reader.onerror = () => reject(new Error('Could not read the recorded audio'));
    reader.readAsDataURL(blob);
  });
}

export function isSpeechRecognitionSupported(): boolean {
  return REMOTE_PROVIDER ? recorderSupported() : getRecognitionCtor() !== null;
}

function speakBrowser(text: string, lang: Lang): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = SPEECH_LOCALE[lang] || 'en-IN';
  utterance.rate = 0.95;
  window.speechSynthesis.speak(utterance);
}

async function speakRemote(text: string, lang: Lang): Promise<void> {
  try {
    const data = await voiceSynthesize(text, lang);
    const audio = new Audio(`data:${data.mime_type || 'audio/mpeg'};base64,${data.audio_base64}`);
    await audio.play();
  } catch (err) {
    // The provider is an upgrade, not a hard dependency: if it is unconfigured
    // or unreachable, keep the assistant usable with the on-device voice.
    console.warn('Server TTS unavailable; using browser speech synthesis.', err);
    speakBrowser(text, lang);
  }
}

/** Speak a reply in the locale matching the selected UI language. */
export function speakText(text: string, lang: Lang): void {
  if (!text) return;
  if (REMOTE_PROVIDER) {
    void speakRemote(text, lang);
    return;
  }
  speakBrowser(text, lang);
}

export function stopSpeaking(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

interface VoiceInputProps {
  lang: Lang;
  onTranscript: (text: string) => void;
  disabled?: boolean;
  label?: string;
}

/**
 * Push-to-talk input. When SpeechRecognition is unavailable the button stays
 * visible but disabled with an explanatory title — the text input beside it
 * remains fully usable.
 */
export const VoiceInput: React.FC<VoiceInputProps> = ({ lang, onTranscript, disabled = false, label }) => {
  const recognitionCtor = useRef<RecognitionCtor | null>(REMOTE_PROVIDER ? null : getRecognitionCtor()).current;
  const canUse = REMOTE_PROVIDER ? recorderSupported() : recognitionCtor !== null;
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const releaseStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  const stop = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    setListening(false);
  }, []);

  const startRemoteRecording = useCallback(async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = async () => {
        releaseStream();
        recorderRef.current = null;
        setListening(false);
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        chunksRef.current = [];
        if (!blob.size) {
          setError('No speech detected. Please try again or type instead.');
          return;
        }
        try {
          const audioBase64 = await blobToBase64(blob);
          const data = await voiceTranscribe(audioBase64, lang);
          const transcript = (data.transcript || '').trim();
          if (transcript) onTranscript(transcript);
          else setError('No speech detected. Please try again or type instead.');
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Voice transcription failed. Please type instead.');
        }
      };
      recorderRef.current = recorder;
      recorder.start();
      setListening(true);
    } catch {
      releaseStream();
      setError('Microphone permission denied. Please type instead.');
      setListening(false);
    }
  }, [lang, onTranscript, releaseStream]);

  const toggle = useCallback(() => {
    if (!canUse || disabled) return;
    if (listening) {
      stop();
      return;
    }
    if (REMOTE_PROVIDER) {
      void startRemoteRecording();
      return;
    }
    setError(null);
    try {
      const recognition = new (recognitionCtor as RecognitionCtor)();
      recognition.lang = SPEECH_LOCALE[lang] || 'en-IN';
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onresult = (event) => {
        const result = event.results?.[event.resultIndex ?? 0];
        const transcript = result?.[0]?.transcript?.trim();
        if (transcript) onTranscript(transcript);
      };
      recognition.onerror = (event) => {
        setError(event.error === 'not-allowed'
          ? 'Microphone permission denied. Please type instead.'
          : `Speech input failed (${event.error}). Please type instead.`);
        setListening(false);
      };
      recognition.onend = () => {
        recognitionRef.current = null;
        setListening(false);
      };
      recognitionRef.current = recognition;
      recognition.start();
      setListening(true);
    } catch {
      setError('Speech input could not start. Please type instead.');
      setListening(false);
    }
  }, [canUse, disabled, lang, listening, onTranscript, recognitionCtor, startRemoteRecording, stop]);

  useEffect(() => {
    if (!canUse) return;
    return () => {
      recognitionRef.current?.stop();
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      releaseStream();
    };
  }, [canUse, releaseStream]);

  const buttonLabel = listening ? t('voice.stop', lang) : t('voice.listen', lang);
  const title = !canUse ? t('voice.unsupported', lang) : (label ?? buttonLabel);

  return (
    <span className="inline-flex flex-col items-center">
      <button
        type="button"
        onClick={toggle}
        disabled={!canUse || disabled}
        aria-label={buttonLabel}
        aria-pressed={listening}
        title={title}
        className={`w-12 h-12 min-w-[48px] min-h-[48px] rounded-full flex items-center justify-center shrink-0 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-fresh focus-visible:ring-offset-2 ${
          listening
            ? 'bg-red-500 hover:bg-red-600 text-white animate-pulse'
            : 'bg-brand-fresh/25 hover:bg-brand-fresh/40 text-brand-deep'
        } disabled:opacity-40 disabled:cursor-not-allowed`}
      >
        {listening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
      </button>
      {!canUse && (
        <span className="mt-1 max-w-[10rem] text-center text-[10px] leading-tight text-foreground-muted" role="status">
          {t('voice.unsupported', lang)}
        </span>
      )}
      {error && <span className="mt-1 max-w-[10rem] text-center text-[10px] text-red-600" role="alert">{error}</span>}
    </span>
  );
};

export default VoiceInput;
