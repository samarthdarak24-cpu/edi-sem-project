import { User, Bot } from "lucide-react";

interface TranscriptProps {
  messages: { role: "user" | "ai"; text: string; timestamp?: number }[];
  onClear?: () => void;
}

export const Transcript: React.FC<TranscriptProps> = ({ messages }) => {
  if (!messages.length) return null;

  return (
    <>
      {messages.map((m, i) => (
        <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
          <div className={`flex items-start gap-2 max-w-[88%] ${m.role === "user" ? "flex-row-reverse" : ""}`}>
            {/* Avatar */}
            {m.role === "ai" && (
              <div className="w-6 h-6 rounded-full bg-[#1c3a28] flex items-center justify-center shrink-0 mt-0.5">
                <Bot className="w-3.5 h-3.5 text-white" />
              </div>
            )}
            {m.role === "user" && (
              <div className="w-6 h-6 rounded-full bg-[#1c3a28]/10 flex items-center justify-center shrink-0 mt-0.5">
                <User className="w-3.5 h-3.5 text-[#1c3a28]" />
              </div>
            )}
            {/* Bubble */}
            <div
              className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                m.role === "user"
                  ? "bg-[#1c3a28] text-white rounded-br-md"
                  : "bg-[#f5f8f5] border border-[#e0ebe2] text-foreground rounded-bl-md"
              }`}
            >
              {m.text}
            </div>
          </div>
        </div>
      ))}
    </>
  );
};
