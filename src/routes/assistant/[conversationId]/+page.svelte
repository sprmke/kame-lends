<script lang="ts">
	import AssistantPanel from '$lib/components/assistant/AssistantPanel.svelte';
	import { page } from '$app/state';

	const conversationId = $derived(page.params.conversationId ?? null);
</script>

<svelte:head>
	<title>Ask Kame</title>
</svelte:head>

<div class="assistant-page mx-auto flex w-full max-w-6xl flex-col px-2 pt-2 lg:px-0 lg:pt-0">
	<div
		class="assistant-page-shell overflow-hidden rounded-[1.5rem] border border-border/60 bg-background shadow-[var(--shadow-card)] lg:rounded-[1.75rem]"
	>
		<AssistantPanel variant="page" initialConversationId={conversationId} />
	</div>
</div>
