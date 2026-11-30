<script lang="ts">
  import BrandMark from "$lib/components/BrandMark.svelte";
  import { cn } from "$lib/utils";

  type Size = "xs" | "sm" | "md" | "lg" | "xl";

  interface Props {
    size?: Size;
    variant?: "solid" | "glass";
    class?: string;
  }

  let { size = "md", variant = "solid", class: className }: Props = $props();

  const containerClasses: Record<Size, string> = {
    xs: "h-7 w-7 rounded-lg",
    sm: "h-8 w-8 rounded-xl",
    md: "h-9 w-9 rounded-xl",
    lg: "h-10 w-10 rounded-2xl",
    xl: "h-11 w-11 rounded-2xl",
  };

  /** ~74% of the container, matching the exported app icon. */
  const markClasses: Record<Size, string> = {
    xs: "size-[21px]",
    sm: "size-6",
    md: "size-[27px]",
    lg: "size-[30px]",
    xl: "size-[33px]",
  };
</script>

<span
  class={cn(
    "inline-flex shrink-0 items-center justify-center",
    containerClasses[size],
    // Same flat brand orange as the exported app icon.
    variant === "solid" && "bg-[#fb9f44] text-white",
    variant === "glass" && "bg-white/15 text-white",
    className,
  )}
>
  <BrandMark class={markClasses[size]} />
</span>
