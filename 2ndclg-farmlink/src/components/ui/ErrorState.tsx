import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorStateProps {
  message: string;
  onRetry?: () => void;
}

export const ErrorState: React.FC<ErrorStateProps> = ({ message, onRetry }) => (
  <div className="flex flex-col items-center justify-center py-16 gap-4">
    <AlertTriangle size={40} className="text-red-500" />
    <p className="text-foreground-secondary text-sm font-medium text-center max-w-md">{message}</p>
    {onRetry && (
      <button
        onClick={onRetry}
        className="flex items-center gap-2 px-4 py-2 bg-brand-deep text-white rounded-xl font-semibold text-sm hover:bg-[#1c2e24] transition-colors"
      >
        <RefreshCw size={14} /> Retry
      </button>
    )}
  </div>
);
