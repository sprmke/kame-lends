<script lang="ts">
	import type { AssistantConversationDto } from '$lib/assistant/types';
	import { cn } from '$lib/utils';
	import { Check, MessageSquare, Pencil, Plus, Search, Trash2, X } from 'lucide-svelte';

	interface Props {
		conversations: AssistantConversationDto[];
		activeId: string | null;
		loading: boolean;
		onOpen: (id: string) => void;
		onNew: () => void;
		onDelete: (id: string) => void;
		onRename: (id: string, title: string) => void;
		onClearAll: () => void;
		/** Shown when this list is an overlay drawer (panel / phone). */
		onClose?: () => void;
	}

	let {
		conversations,
		activeId,
		loading,
		onOpen,
		onNew,
		onDelete,
		onRename,
		onClearAll,
		onClose
	}: Props = $props();
	let query = $state('');
	let editingId = $state<string | null>(null);
	let editingTitle = $state('');

	const filtered = $derived(
		conversations.filter((conversation) =>
			conversation.title.toLowerCase().includes(query.trim().toLowerCase())
		)
	);

	const groups = $derived.by(() => {
		const today = new Date();
		const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
		const buckets: Array<{ label: string; items: AssistantConversationDto[] }> = [
			{ label: 'Today', items: [] },
			{ label: 'Yesterday', items: [] },
			{ label: 'Earlier', items: [] }
		];
		for (const conversation of filtered) {
			const time = new Date(conversation.updatedAt).getTime();
			if (time >= startOfDay) buckets[0].items.push(conversation);
			else if (time >= startOfDay - 86_400_000) buckets[1].items.push(conversation);
			else buckets[2].items.push(conversation);
		}
		return buckets.filter((bucket) => bucket.items.length > 0);
	});

	function beginRename(conversation: AssistantConversationDto) {
		editingId = conversation.id;
		editingTitle = conversation.title;
	}

	function commitRename() {
		if (editingId && editingTitle.trim()) onRename(editingId, editingTitle.trim());
		editingId = null;
	}

	function confirmClear() {
		if (conversations.length === 0) return;
		if (window.confirm('Delete all assistant conversations? This cannot be undone.')) {
			onClearAll();
		}
	}
</script>

<div class="flex h-full min-h-0 flex-col bg-background">
	<div class="flex shrink-0 items-center gap-2 border-b border-border/60 px-3 py-3">
		{#if onClose}
			<button
				type="button"
				class="native-press inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground touch-target"
				aria-label="Close history"
				onclick={onClose}
			>
				<X class="size-4" />
			</button>
		{/if}
		<p class="min-w-0 flex-1 text-xs font-semibold tracking-[0.08em] text-muted-foreground uppercase">
			History
		</p>
		<button
			type="button"
			class="native-press inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-foreground hover:bg-muted touch-target"
			aria-label="New chat"
			onclick={onNew}
		>
			<Plus class="size-[18px]" />
		</button>
	</div>

	<div class="shrink-0 border-b border-border/50 px-3 py-2.5">
		<label
			class="flex min-h-11 items-center gap-2 rounded-xl border border-border/70 bg-muted/50 px-3 focus-within:border-primary/45 focus-within:bg-card"
		>
			<Search class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
			<input
				bind:value={query}
				placeholder="Search"
				class="min-w-0 flex-1 bg-transparent py-2.5 text-sm outline-none placeholder:text-muted-foreground/70"
				aria-label="Search conversations"
			/>
			{#if query}
				<button
					type="button"
					class="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
					aria-label="Clear search"
					onclick={() => (query = '')}
				>
					<X class="size-3.5" />
				</button>
			{/if}
		</label>
	</div>

	<div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-2">
		{#if loading}
			<div class="space-y-2 p-1" aria-busy="true" aria-label="Loading conversations">
				{#each [0, 1, 2, 3] as index (index)}
					<div class="h-11 animate-pulse rounded-xl bg-muted/60"></div>
				{/each}
			</div>
		{:else if filtered.length === 0}
			<div class="flex flex-col items-center px-4 py-10 text-center">
				<div
					class="flex size-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground"
				>
					<MessageSquare class="size-5" />
				</div>
				<p class="mt-3 text-sm font-medium text-foreground">
					{conversations.length === 0 ? 'No conversations yet' : 'No match'}
				</p>
				<p class="mt-1 max-w-[14rem] text-[13px] leading-snug text-muted-foreground">
					{conversations.length === 0 ? 'Ask a question to start.' : 'Try a different search.'}
				</p>
				{#if conversations.length === 0}
					<button
						type="button"
						class="native-press mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-inverse px-4 text-sm font-semibold text-inverse-foreground shadow-[var(--shadow-pin)]"
						onclick={onNew}
					>
						<Plus class="size-4" />
						New chat
					</button>
				{/if}
			</div>
		{:else}
			{#each groups as group}
				<p
					class="px-2.5 pt-3 pb-1.5 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase first:pt-1"
				>
					{group.label}
				</p>
				<ul class="space-y-0.5">
					{#each group.items as conversation (conversation.id)}
						<li
							class={[
								'group flex items-center gap-0.5 rounded-xl px-1 transition-colors',
								conversation.id === activeId
									? 'bg-inverse text-inverse-foreground'
									: 'hover:bg-muted/70'
							]}
						>
							{#if editingId === conversation.id}
								<div class="flex min-h-11 flex-1 items-center gap-1 py-1 pl-1">
									<input
										bind:value={editingTitle}
										class="min-h-9 min-w-0 flex-1 rounded-lg border border-border/70 bg-background px-2.5 text-sm text-foreground outline-none focus:border-primary/45"
										aria-label="Conversation title"
										onkeydown={(event) => {
											if (event.key === 'Enter') commitRename();
											if (event.key === 'Escape') editingId = null;
										}}
									/>
									<button
										type="button"
										class="inline-flex size-9 items-center justify-center rounded-lg text-primary-strong hover:bg-primary/10"
										aria-label="Save title"
										onclick={commitRename}
									>
										<Check class="size-4" />
									</button>
								</div>
							{:else}
								<button
									type="button"
									class={[
										'flex min-h-11 min-w-0 flex-1 items-center gap-2.5 px-2.5 py-2 text-left text-sm font-medium',
										conversation.id === activeId
											? 'text-inverse-foreground'
											: 'text-foreground'
									]}
									onclick={() => onOpen(conversation.id)}
								>
									<MessageSquare
										class={cn(
											'size-4 shrink-0',
											conversation.id === activeId
												? 'text-inverse-foreground/80'
												: 'text-muted-foreground'
										)}
									/>
									<span class="truncate">{conversation.title}</span>
								</button>
								<button
									type="button"
									class={[
										'inline-flex size-9 shrink-0 items-center justify-center rounded-lg opacity-100 transition-opacity lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100',
										conversation.id === activeId
											? 'text-inverse-foreground/80 hover:bg-black/10 dark:hover:bg-white/10'
											: 'text-muted-foreground hover:bg-muted hover:text-foreground'
									]}
									aria-label={`Rename ${conversation.title}`}
									onclick={() => beginRename(conversation)}
								>
									<Pencil class="size-3.5" />
								</button>
								<button
									type="button"
									class={[
										'inline-flex size-9 shrink-0 items-center justify-center rounded-lg opacity-100 transition-opacity lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100',
										conversation.id === activeId
											? 'text-inverse-foreground/80 hover:bg-destructive/20 hover:text-destructive'
											: 'text-muted-foreground hover:bg-destructive/10 hover:text-destructive'
									]}
									aria-label={`Delete ${conversation.title}`}
									onclick={() => onDelete(conversation.id)}
								>
									<Trash2 class="size-3.5" />
								</button>
							{/if}
						</li>
					{/each}
				</ul>
			{/each}
		{/if}
	</div>

	{#if conversations.length > 0}
		<div class="shrink-0 border-t border-border/60 px-3 py-2.5">
			<button
				type="button"
				class="native-press inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-medium text-muted-foreground hover:bg-destructive/8 hover:text-destructive"
				onclick={confirmClear}
			>
				<Trash2 class="size-3.5" /> Clear all
			</button>
		</div>
	{/if}
</div>
