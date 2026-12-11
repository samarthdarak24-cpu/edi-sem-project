import React from 'react';
import { Loader2 } from 'lucide-react';

export const Loading: React.FC<{ text?: string }> = ({ text }) => (
  <div className="flex flex-col items-center justify-center py-16 gap-4">
    <Loader2 size={40} className="animate-spin text-brand-deep" />
    {text && <p className="text-foreground-secondary text-sm font-medium">{text}</p>}
  </div>
);
