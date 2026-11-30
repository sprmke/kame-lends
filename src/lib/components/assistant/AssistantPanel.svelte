<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { fade, fly } from 'svelte/transition';
	import { quintOut } from 'svelte/easing';
	import { goto } from '$app/navigation';
	import { AssistantStore } from '$lib/assistant/store.svelte';
	import { useAiStatus } from '$lib/ai-status.svelte';
	import { page } from '$app/state';
	import Thread from './Thread.svelte';
	import Composer from './Composer.svelte';
	import HistoryList from './HistoryList.svelte';
	import { Button } from '$lib/components/ui/button';
	import { ArrowUpRight, History, Plus, Sparkles, X } from 'lucide-svelte';

	interface Props {
		variant?: 'panel' | 'page';
		initialConversationId?: string | null;
		onClose?: () => void;
	}

	let { variant = 'panel', initialConversationId = null, onClose }: Props = $props();

	const store = new AssistantStore();
	const ai = useAiStatus();
	let historyOpen = $state(false);
	let reduceMotion = $state(false);
	const RESTORE_KEY = 'kl-assistant:last';
	onDestroy(() => store.stop());
	const restoredConversationId =
		variant === 'panel' && typeof sessionStorage !== 'undefined'
			? sessionStorage.getItem(RESTORE_KEY)
			: null;

	const currentPath = $derived(page.url.pathname);
	const isAssistantRoute = $derived(currentPath.startsWith('/assistant'));
	const pagePath = $derived(isAssistantRoute ? null : currentPath);
	const isOwner = $derived(
		Boolean(
			(page.data as { navCapabilities?: { isAdminWorkspace?: boolean } }).navCapabilities
				?.isAdminWorkspace
		)
	);

	const pageLabel = $derived.by(() => {
		const path = pagePath ?? '';
		const loan = /^\/loans\/(\d+)/.exec(path);
		if (loan) return `Viewing Loan #${loan[1]}`;
		const borrower = /^\/borrowers\/(\d+)/.exec(path);
		if (borrower) return 'Viewing a borrower';
		const investor = /^\/investors\/(\d+)/.exec(path);
		if (investor) return 'Viewing an investor';
		const debt = /^\/debts\/(\d+)/.exec(path);
		if (debt) return 'Viewing a bank loan';
		const group = /^\/groups\/(\d+)/.exec(path);
		if (group) return 'Viewing a group';
		if (path === '/loans') return 'Viewing loans';
		if (path === '/dashboard') return 'Viewing the dashboard';
		return null;
	});

	const historyMotionMs = $derived(reduceMotion ? 0 : 220);
	const historyFadeMs = $derived(reduceMotion ? 0 : 160);

	onMount(() => {
		const media = window.matchMedia('(prefers-reduced-motion: reduce)');
		const sync = () => (reduceMotion = media.matches);
		sync();
		media.addEventListener('change', sync);
		return () => media.removeEventListener('change', sync);
	});

	$effect(() => {
		void store.init({
			page: pagePath,
			conversationId: initialConversationId ?? restoredConversationId
		});
	});

	$effect(() => {
		if (variant !== 'panel') return;
		if (store.conversationId) sessionStorage.setItem(RESTORE_KEY, store.conversationId);
	});

	function send(text: string, image?: string) {
		void store.send(text, image);
	}

	function openConversation(id: string) {
		historyOpen = false;
		void store.loadConversation(id);
		if (variant === 'page') {
			history.replaceState({}, '', `/assistant/${id}`);
		}
	}

	function newChat() {
		store.newConversation();
		if (variant === 'panel') sessionStorage.removeItem(RESTORE_KEY);
		historyOpen = false;
		if (variant === 'page') {
			history.replaceState({}, '', '/assistant');
		}
	}

	function closeHistory() {
		historyOpen = false;
	}

	async function openExpanded() {
		const href = store.conversationId ? `/assistant/${store.conversationId}` : '/assistant';
		onClose?.();
		const doc = document as Document & {
			startViewTransition?: (update: () => void | Promise<void>) => {
				finished: Promise<void>;
			};
		};
		if (doc.startViewTransition && !reduceMotion) {
			const transition = doc.startViewTransition(() => goto(href));
			await transition.finished.catch(() => undefined);
			return;
		}
		await goto(href);
	}

	function onWindowKeydown(event: KeyboardEvent) {
		if (event.key !== 'Escape') return;
		if (historyOpen) {
			event.preventDefault();
			historyOpen = false;
			return;
		}
		if (variant === 'panel' && !store.streaming) {
			onClose?.();
		}
	}
</script>

<svelte:window onkeydown={onWindowKeydown} />

<div
	class={[
		'assistant-shell relative flex h-full min-h-0 flex-col bg-background',
		variant === 'page' && 'assistant-shell-page h-[calc(100dvh-8.5rem)] lg:h-[calc(100dvh-2.5rem)]'
	]}
>
	<header
		class="relative z-30 flex shrink-0 items-center gap-2 border-b border-border/70 bg-card px-3 py-3 sm:px-4"
	>
		<button
			type="button"
			class={[
				'native-press inline-flex size-11 items-center justify-center rounded-xl bg-muted text-foreground hover:bg-accent touch-target',
				variant === 'page' && 'lg:hidden',
				historyOpen && 'bg-inverse text-inverse-foreground hover:bg-inverse'
			]}
			aria-label="Conversation history"
			aria-expanded={historyOpen}
			aria-controls="assistant-history-drawer"
			onclick={() => (historyOpen = !historyOpen)}
		>
			<History class="size-[18px]" />
		</button>
		<div class="flex min-w-0 flex-1 items-center gap-3">
			<div
				class="btn-gradient flex size-11 shrink-0 items-center justify-center rounded-full text-primary-foreground shadow-[var(--shadow-primary)]"
			>
				<Sparkles class="size-5" />
			</div>
			<div class="min-w-0">
				<p class="truncate text-base font-bold leading-tight tracking-tight">Ask Kame</p>
				<p class="mt-0.5 truncate text-[13px] leading-tight text-muted-foreground">
					Read-only answers
				</p>
			</div>
		</div>
		<button
			type="button"
			class="native-press inline-flex size-11 items-center justify-center rounded-xl bg-muted text-foreground hover:bg-accent touch-target"
			aria-label="New chat"
			onclick={newChat}
		>
			<Plus class="size-[18px]" />
		</button>
		{#if variant === 'panel'}
			<Button
				variant="ghost"
				size="icon"
				class="size-11 rounded-xl bg-muted"
				onclick={() => void openExpanded()}
				aria-label="Open the full assistant"
			>
				<ArrowUpRight class="size-[18px]" />
			</Button>
			<button
				type="button"
				class="native-press inline-flex size-11 items-center justify-center rounded-xl bg-muted text-foreground hover:bg-accent touch-target"
				aria-label="Close assistant"
				onclick={onClose}
			>
				<X class="size-[18px]" />
			</button>
		{/if}
	</header>

	{#if !ai.loaded}
		<div class="flex flex-1 items-center justify-center">
			<div
				class="size-7 rounded-full border-2 border-muted border-t-primary"
				class:animate-spin={!reduceMotion}
				role="status"
				aria-label="Loading"
			></div>
		</div>
	{:else if !ai.assistantChat}
		<div class="flex flex-1 flex-col items-center justify-center px-6 text-center">
			<div class="flex size-16 items-center justify-center rounded-full bg-muted text-muted-foreground">
				<Sparkles class="size-7" />
			</div>
			<p class="mt-4 text-lg font-bold tracking-tight">Assistant unavailable</p>
			<p class="mt-1.5 max-w-[18rem] text-sm leading-snug text-muted-foreground">
				Ask Kame is turned off for this account right now.
			</p>
		</div>
	{:else}
		<div class="relative flex min-h-0 flex-1">
			{#if variant === 'page'}
				<aside
					class="hidden w-[18.5rem] shrink-0 border-r border-border/60 bg-card/40 lg:block xl:w-[20rem]"
					aria-label="Conversation history"
				>
					<HistoryList
						conversations={store.conversations}
						activeId={store.conversationId}
						loading={store.loadingHistory}
						onOpen={openConversation}
						onNew={newChat}
						onDelete={(id) => void store.deleteConversation(id)}
						onRename={(id, title) => void store.renameConversation(id, title)}
						onClearAll={() => void store.clearAll()}
					/>
				</aside>
			{/if}

			{#if historyOpen}
				<div
					id="assistant-history-drawer"
					class={[
						'absolute inset-0 z-20 flex',
						variant === 'page' && 'lg:hidden'
					]}
					transition:fade={{ duration: historyFadeMs }}
				>
					<aside
						class="relative z-10 flex h-full w-[min(20rem,88%)] max-w-full flex-col border-r border-border/70 bg-background shadow-[var(--shadow-elevated-lg)]"
						transition:fly={{ x: -28, duration: historyMotionMs, easing: quintOut }}
						aria-label="Conversation history"
					>
						<HistoryList
							conversations={store.conversations}
							activeId={store.conversationId}
							loading={store.loadingHistory}
							onOpen={openConversation}
							onNew={newChat}
							onDelete={(id) => void store.deleteConversation(id)}
							onRename={(id, title) => void store.renameConversation(id, title)}
							onClearAll={() => void store.clearAll()}
							onClose={closeHistory}
						/>
					</aside>
					<button
						type="button"
						class="modal-scrim min-h-0 min-w-0 flex-1 cursor-pointer border-0 p-0"
						aria-label="Close history"
						onclick={closeHistory}
					></button>
				</div>
			{/if}

			<div class="flex min-h-0 min-w-0 flex-1 flex-col">
				<Thread
					messages={store.messages}
					steps={store.steps}
					phase={store.phase}
					streaming={store.streaming}
					loading={store.loading}
					error={store.error}
					page={pagePath}
					{isOwner}
					onAsk={send}
					onFeedback={(id, value) => void store.feedback(id, value)}
					onRegenerate={() => void store.regenerate()}
				/>
				<Composer
					streaming={store.streaming}
					pins={store.pins}
					pageLabel={pageLabel}
					onSend={send}
					onStop={() => store.stop()}
					onAddPin={(pin) => store.addPin(pin)}
					onRemovePin={(pin) => store.removePin(pin)}
				/>
			</div>
		</div>
	{/if}
</div>
