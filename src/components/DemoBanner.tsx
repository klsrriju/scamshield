import React from 'react';
import { FlaskConical } from 'lucide-react';
import { Button } from './ui/Primitives.tsx';

export function DemoBanner({ onSwitchToLive }: { onSwitchToLive: () => void }) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs sm:text-sm"
    >
      <div className="flex items-center gap-2.5">
        <FlaskConical className="w-4 h-4 text-amber-400 shrink-0" />
        <span>
          <strong className="font-semibold text-amber-100">Demo Environment:</strong> Showing strictly isolated
          fictional sample data for demonstration. These are not real incidents and are never mixed into Live Workspace totals.
        </span>
      </div>
      <Button variant="secondary" size="sm" onClick={onSwitchToLive}>
        Switch to Live Workspace
      </Button>
    </div>
  );
}
