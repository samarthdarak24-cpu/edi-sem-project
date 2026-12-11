import React from 'react';
import { Package } from 'lucide-react';

interface EmptyProps {
  text?: string;
}

export const Empty: React.FC<EmptyProps> = ({ text }) => (
  <div className="flex flex-col items-center justify-center py-16 gap-3">
    <Package size={40} className="text-foreground-secondary opacity-30" />
    <p className="text-foreground-secondary text-sm font-medium text-center">{text || 'No data found'}</p>
  </div>
);
