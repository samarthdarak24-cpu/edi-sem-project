import { MessageCircle } from "lucide-react";

interface VoiceButtonProps {
  onClick?: () => void;
}

export const VoiceButton: React.FC<VoiceButtonProps> = ({ onClick }) => {
  return (
    <button
      onClick={onClick}
      aria-label="Open AI Assistant"
      className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-[#1c3a28] hover:bg-[#2d5a3d] text-white shadow-lg transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1c3a28] focus-visible:ring-offset-2 hover:scale-105 active:scale-95"
      title="Open AI Assistant (Saathi)"
    >
      <MessageCircle className="w-6 h-6" />
    </button>
  );
};
