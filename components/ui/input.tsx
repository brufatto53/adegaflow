import * as React from "react";
import { cn } from "@/lib/utils";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, label, hint, error, ...props }, ref) => {
    const inputElement = (
      <input
        type={type}
        className={cn(
          "flex h-10 w-full rounded-lg border border-zinc-800 bg-zinc-900/80 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/70 focus:ring-1 focus:ring-amber-500/50 disabled:cursor-not-allowed disabled:opacity-50 transition-all",
          error && "border-red-500/60 focus:border-red-500",
          className
        )}
        ref={ref}
        {...props}
      />
    );

    if (!label && !hint && !error) {
      return inputElement;
    }

    return (
      <div className="w-full">
        {label && (
          <label className="mb-1.5 block text-xs font-medium text-zinc-300">{label}</label>
        )}
        {inputElement}
        {hint && !error && <p className="mt-1 text-[11px] text-zinc-500">{hint}</p>}
        {error && <p className="mt-1 text-[11px] text-red-400">{error}</p>}
      </div>
    );
  }
);
Input.displayName = "Input";
