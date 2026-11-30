<script lang="ts">
  import { BRAND_MARK_PATHS, BRAND_MARK_VIEWBOX } from "$lib/brand-mark";
  import { cn } from "$lib/utils";

  interface Props {
    class?: string;
  }

  let { class: className }: Props = $props();
</script>

<svg
  viewBox={BRAND_MARK_VIEWBOX}
  fill="currentColor"
  xmlns="http://www.w3.org/2000/svg"
  class={cn("shrink-0", className)}
  aria-hidden="true"
>
  {#each BRAND_MARK_PATHS as path (path)}
    <path d={path} />
  {/each}
</svg>
