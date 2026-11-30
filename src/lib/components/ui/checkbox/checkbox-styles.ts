import { cn } from "$lib/utils";

/** Shared visual tokens for Checkbox + CheckboxDisplay (matches kame-homes). */
export const checkboxRootClassName = cn(
  "border-muted-foreground/40 bg-card size-5 shrink-0 rounded-[0.375rem] border-2",
  "transition-[color,background-color,border-color,box-shadow] duration-150 ease-out",
  "hover:border-primary/70",
  "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none",
  "data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground",
  "data-[state=checked]:shadow-[0_1px_3px_color-mix(in_srgb,var(--primary)_35%,transparent)]",
  "data-[state=indeterminate]:border-primary data-[state=indeterminate]:bg-primary data-[state=indeterminate]:text-primary-foreground",
  "data-[state=indeterminate]:shadow-[0_1px_3px_color-mix(in_srgb,var(--primary)_35%,transparent)]",
  "disabled:cursor-not-allowed disabled:opacity-50",
);

export const checkboxIndicatorClassName =
  "grid place-content-center text-current [&>svg]:size-3.5 [&>svg]:stroke-[3]";
