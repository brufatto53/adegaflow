import React from "react";
import { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  action,
  className = "",
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center p-8 sm:p-12 text-center rounded-2xl border border-dashed border-zinc-800 bg-[#0d0f13]/60 ${className}`}
    >
      <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 mb-4 shadow-lg shadow-amber-500/5">
        <Icon className="h-7 w-7" />
      </div>

      <h3 className="text-base font-bold text-white tracking-wide mb-1.5">{title}</h3>
      <p className="text-xs text-zinc-400 max-w-sm mb-6 leading-relaxed">{description}</p>

      {action ? (
        <div>{action}</div>
      ) : (
        actionLabel &&
        onAction && (
          <Button
            onClick={onAction}
            size="sm"
            className="font-semibold shadow-md shadow-amber-500/10"
          >
            {actionLabel}
          </Button>
        )
      )}
    </div>
  );
}
