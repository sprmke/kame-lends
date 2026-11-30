<script lang="ts">
	import type { AssistantMessageDto, AssistantPhase, ToolStep } from '$lib/assistant/types';
	import { starterPrompts } from '$lib/assistant/quick-tools';
	import MarkdownText from './MarkdownText.svelte';
	import AssistantTurn from './AssistantTurn.svelte';
	import { Sparkles } from 'lucide-svelte';

	interface Props {
		messages: AssistantMessageDto[];
		steps: ToolStep[];
		phase: AssistantPhase | null;
		streaming: boolean;
		loading: boolean;
		error: { code: string; message: string } | null;
		page: string | null;
		isOwner: boolean;
		onAsk: (message: string) => void;
		onFeedback: (messageId: string, value: 1 | -1) => void;
		onRegenerate: () => void;
	}

	let {
		messages,
		steps,
		phase,
		streaming,
		loading,
		error,
		page,
		isOwner,
		onAsk,
		onFeedback,
		onRegenerate
	}: Props = $props();

	let scroller = $state<HTMLDivElement | null>(null);

	const starters = $derived(starterPrompts({ page, isOwner }));
	const lastSignature = $derived(
		`${messages.length}:${messages.at(-1)?.text.length ?? 0}:${messages.at(-1)?.blocks.length ?? 0}`
	);

	$effect(() => {
		void lastSignature;
		if (!scroller) return;
		const nearBottom =
			scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 180;
		if (nearBottom || streaming) {
			requestAnimationFrame(() => {
				scroller?.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' });
			});
		}
	});

	$effect(() => {
		if (!loading && scroller && messages.length > 0) {
			requestAnimationFrame(() => {
				scroller?.scrollTo({ top: scroller.scrollHeight });
			});
		}
	});
</script>

<div
	bind:this={scroller}
	class="assistant-thread min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-5 sm:px-4 lg:px-6"
>
	{#if messages.length === 0 && !loading}
		<div class="assistant-empty flex h-full flex-col items-center justify-center px-2 py-10 text-center">
			<div
				class="btn-gradient flex size-16 items-center justify-center rounded-full text-primary-foreground shadow-[var(--shadow-primary)]"
			>
				<Sparkles class="size-7" />
			</div>
			<p class="mt-5 text-xl font-bold tracking-tight sm:text-[1.35rem]">
				Ask about your lending data
			</p>
			<p class="mt-2 max-w-[22rem] text-sm leading-snug text-muted-foreground">
				Balances, dues, interest, and payments, with the math shown.
			</p>
			<div class="mt-6 flex w-full max-w-md flex-col items-stretch gap-2.5">
				{#each starters as starter}
					<button
						type="button"
						class="native-press min-h-12 rounded-2xl border border-border bg-card px-4 py-3 text-left text-sm font-medium shadow-[var(--shadow-card)] transition-colors hover:border-primary/45 hover:bg-primary-soft"
						onclick={() => onAsk(starter.prompt)}
					>
						{starter.label}
					</button>
				{/each}
			</div>
			<p class="mt-5 max-w-[20rem] text-[12px] leading-snug text-muted-foreground">
				Reads only what you can already see. Never changes anything.
			</p>
		</div>
	{:else}
		<div class="mx-auto w-full max-w-3xl space-y-4 pb-2">
			{#if loading}
				<div class="space-y-2 py-2" aria-busy="true" aria-label="Loading conversation">
					<div class="h-3 w-1/3 animate-pulse rounded bg-muted"></div>
					<div class="h-12 w-full animate-pulse rounded-xl bg-muted/60"></div>
					<div class="h-3 w-1/2 animate-pulse rounded bg-muted"></div>
				</div>
			{/if}
			{#if error && !streaming}
				<div class="rounded-2xl bg-destructive-soft px-4 py-3 text-sm text-destructive">
					{error.message}
				</div>
			{/if}
			{#each messages as message, index (message.id)}
				{#if message.role === 'user'}
					<div class="flex justify-end">
						<div
							class="btn-gradient max-w-[min(85%,36rem)] rounded-[1.25rem] rounded-br-md px-4 py-2.5 text-sm leading-relaxed text-primary-foreground shadow-[var(--shadow-primary)]"
						>
							<MarkdownText text={message.text} class="text-primary-foreground" />
						</div>
					</div>
				{:else}
					<div class="flex gap-2.5">
						<div
							class="btn-gradient mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full text-primary-foreground"
						>
							<Sparkles class="size-4" />
						</div>
						<div
							class="min-w-0 flex-1 rounded-[1.25rem] rounded-tl-md bg-card px-4 py-3.5 text-sm shadow-[var(--shadow-card)]"
						>
							<AssistantTurn
								{message}
								steps={index === messages.length - 1 ? steps : (message.toolTrace ?? [])}
								phase={index === messages.length - 1 ? phase : null}
								streaming={streaming && index === messages.length - 1}
								canRegenerate={!streaming && index === messages.length - 1}
								{onAsk}
								{onFeedback}
								onRegenerate={onRegenerate}
							/>
						</div>
					</div>
				{/if}
			{/each}
		</div>
	{/if}
</div>
