import * as React from "react";
import { cn } from "@/lib/utils";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?:
    | "gold"
    | "primary"
    | "outline-gold"
    | "outline"
    | "secondary"
    | "ghost"
    | "destructive"
    | "danger";
  size?: "sm" | "md" | "lg" | "icon";
  isLoading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "gold", size = "md", isLoading = false, children, disabled, ...props }, ref) => {
    const baseStyles =
      "inline-flex items-center justify-center font-medium transition-all duration-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/50 disabled:opacity-50 disabled:pointer-events-none select-none cursor-pointer";

    const variants = {
      gold: "bg-gradient-to-r from-amber-500 via-amber-400 to-amber-600 text-black font-semibold hover:brightness-110 shadow-lg shadow-amber-500/10 active:scale-[0.98]",
      primary:
        "bg-gradient-to-r from-amber-500 via-amber-400 to-amber-600 text-black font-semibold hover:brightness-110 shadow-lg shadow-amber-500/10 active:scale-[0.98]",
      "outline-gold":
        "border border-amber-500/40 text-amber-400 hover:bg-amber-500/10 hover:border-amber-400 active:scale-[0.98]",
      outline:
        "border border-zinc-700/80 bg-zinc-900/60 text-zinc-200 hover:bg-zinc-800 hover:text-white hover:border-amber-500/40 active:scale-[0.98]",
      secondary:
        "bg-zinc-800/80 text-zinc-200 border border-zinc-700/60 hover:bg-zinc-800 hover:text-white active:scale-[0.98]",
      ghost: "text-zinc-400 hover:text-white hover:bg-zinc-800/60 active:scale-[0.98]",
      destructive:
        "bg-red-500/10 border border-red-500/30 text-red-400 hover:bg-red-500/20 active:scale-[0.98]",
      danger:
        "bg-red-500/10 border border-red-500/30 text-red-400 hover:bg-red-500/20 active:scale-[0.98]",
    };

    const sizes = {
      sm: "text-xs px-2.5 py-1.5 gap-1.5 h-8",
      md: "text-sm px-4 py-2 gap-2 h-10",
      lg: "text-base px-6 py-2.5 gap-2.5 h-12",
      icon: "h-9 w-9 p-0",
    };

    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        className={cn(baseStyles, variants[variant], sizes[size], className)}
        {...props}
      >
        {isLoading && (
          <svg
            className="animate-spin -ml-1 mr-2 h-4 w-4 text-current"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            ></circle>
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            ></path>
          </svg>
        )}
        {children}
      </button>
    );
  }
);

Button.displayName = "Button";
