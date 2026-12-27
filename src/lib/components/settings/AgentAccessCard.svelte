<script lang="ts">
	import ListEmptyState from '$lib/components/common/ListEmptyState.svelte';
	import ResponsiveModal from '$lib/components/common/ResponsiveModal.svelte';
	import * as Card from '$lib/components/ui/card';
	import * as Select from '$lib/components/ui/select';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import {
		AGENT_TOKEN_DEFAULT_DAYS,
		AGENT_TOKEN_MAX_DAYS,
		type AgentScopes,
		type AgentTokenSummary
	} from '$lib/agent-access';
	import { formatDate } from '$lib/format';
	import { toast } from '$lib/toast';
	import { Check, Copy, KeyRound, Plus } from 'lucide-svelte';
	import { tick } from 'svelte';

	const SCOPE_LABELS: Record<AgentScopes, string> = {
		read: 'Read only',
		'read write': 'Read and write'
	};
	const SCOPE_REACH: Record<AgentScopes, string> = {
		read: 'read your loans, payments, loan requests, contacts, groups and bank loans',
		'read write':
			'read, add, change and delete your loans, payments and bank loans, answer loan requests, confirm or reject payments borrowers send, and read your contacts and groups'
	};
	const EXPIRY_DAYS = [30, 90, AGENT_TOKEN_DEFAULT_DAYS, AGENT_TOKEN_MAX_DAYS];

	let { initialTokens = [] }: { initialTokens?: AgentTokenSummary[] } = $props();

	let tokens = $derived(initialTokens);
	let isFormOpen = $state(false);
	let name = $state('');
	let scopes = $state<AgentScopes>('read');
	let expiresInDays = $state(AGENT_TOKEN_DEFAULT_DAYS);
	let isCreating = $state(false);
	let newToken = $state<string | null>(null);
	let isCopied = $state(false);
	let addButton = $state<HTMLElement | null>(null);
	let nameInput = $state<HTMLInputElement | null>(null);
	let newTokenPanel = $state<HTMLElement | null>(null);
	let revokeTarget = $state<AgentTokenSummary | null>(null);
	// Kept while the question closes, so its words do not change.
	let isRemoval = $state(false);
	let isRevoking = $state(false);
	let isRevoked = false;

	// The form that had the focus is gone, so say and show where the token is.
	$effect(() => {
		if (newToken) newTokenPanel?.focus();
	});

	async function openForm() {
		name = '';
		scopes = 'read';
		expiresInDays = AGENT_TOKEN_DEFAULT_DAYS;
		newToken = null;
		isFormOpen = true;
		await tick();
		nameInput?.focus();
	}

	async function closePanel() {
		newToken = null;
		isFormOpen = false;
		await tick();
		addButton?.focus();
	}

	function isExpired(token: AgentTokenSummary) {
		return new Date(token.expiresAt).getTime() <= Date.now();
	}

	function expiryLabel(token: AgentTokenSummary) {
		return `${isExpired(token) ? 'Expired' : 'Expires'} ${formatDate(token.expiresAt)}`;
	}

	function askRevoke(token: AgentTokenSummary) {
		isRemoval = isExpired(token);
		revokeTarget = token;
	}

	async function send(url: string, init: RequestInit, alsoFine?: number) {
		const response = await fetch(url, init);
		const body = await response.json().catch(() => null);
		if (!response.ok && response.status !== alsoFine) throw new Error(body?.error || 'Something went wrong');
		if (response.ok && !body) throw new Error('The answer was cut off. Reload to check your tokens.');
		return body;
	}

	async function handleCreate(event: SubmitEvent) {
		event.preventDefault();
		isCreating = true;
		try {
			const { token, ...created } = await send('/api/agent/tokens', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ name, scopes, expiresInDays })
			});
			tokens = [created, ...tokens];
			scopes = created.scopes;
			newToken = token;
			isCopied = false;
			isFormOpen = false;
		} catch (error) {
			toast.error(error instanceof Error ? error.message : 'Create failed');
		} finally {
			isCreating = false;
		}
	}

	async function copyToken() {
		if (!newToken) return;
		try {
			await navigator.clipboard.writeText(newToken);
			isCopied = true;
			toast.success('Token copied');
		} catch {
			toast.error('Could not copy');
		}
	}

	async function handleRevoke() {
		if (!revokeTarget) return;
		const { id } = revokeTarget;
		isRevoking = true;
		try {
			// 404: already revoked, for example in another tab.
			await send(`/api/agent/tokens/${id}`, { method: 'DELETE' }, 404);
			tokens = tokens.filter((token) => token.id !== id);
			toast.success(isRemoval ? 'Token removed' : 'Token revoked');
			// The question may be closed by now, or open for another token.
			if (revokeTarget?.id === id) {
				isRevoked = true;
				revokeTarget = null;
			} else if (!revokeTarget) {
				await tick();
				if (document.activeElement === document.body) addButton?.focus();
			}
		} catch (error) {
			toast.error(error instanceof Error ? error.message : 'Revoke failed');
		} finally {
			isRevoking = false;
		}
	}
</script>

<Card.Root>
	<Card.Header class="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
		<Card.Title>Agent access</Card.Title>
		{#if !isFormOpen && !newToken}
			<Button
				bind:ref={addButton}
				type="button"
				variant="outline"
				size="sm"
				class="min-h-11"
				aria-label="Add agent token"
				onclick={openForm}
			>
				<Plus class="mr-1 h-3.5 w-3.5" />
				Add
			</Button>
		{/if}
	</Card.Header>
	<Card.Content class="space-y-3">
		<p class="text-muted-foreground text-sm">Let your AI agent work with your loans.</p>

		{#if newToken}
			<div
				bind:this={newTokenPanel}
				class="space-y-3 rounded-xl border border-border/60 bg-card p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-4"
				role="group"
				aria-labelledby="agent-token-created"
				tabindex="-1"
			>
				<p id="agent-token-created" class="text-sm font-medium">Copy your token now. You won't see it again.</p>
				<p class="text-muted-foreground text-sm">
					Anyone who has it can {SCOPE_REACH[scopes]}. Keep it private, like a password.
				</p>
				<code class="bg-muted block rounded-lg p-3 text-sm break-all">{newToken}</code>
				<div class="flex flex-col gap-2 sm:flex-row">
					<Button type="button" size="sm" class="min-h-11 w-full sm:w-auto" onclick={copyToken}>
						{#if isCopied}
							<Check class="mr-1 h-3.5 w-3.5" />
							Copied
						{:else}
							<Copy class="mr-1 h-3.5 w-3.5" />
							Copy
						{/if}
					</Button>
					<Button
						type="button"
						variant="ghost"
						size="sm"
						class="min-h-11 w-full sm:w-auto"
						onclick={closePanel}
					>
						Done
					</Button>
				</div>
			</div>
		{/if}

		{#if isFormOpen}
			<form
				class="space-y-4 rounded-xl border border-border/60 bg-card p-3 sm:p-4"
				onsubmit={handleCreate}
			>
				<div class="space-y-1.5">
					<Label for="agent-token-name">Name</Label>
					<Input
						id="agent-token-name"
						bind:ref={nameInput}
						bind:value={name}
						class="h-11"
						maxlength={60}
						autocomplete="off"
						placeholder="My laptop"
						required
						disabled={isCreating}
					/>
				</div>
				<div class="grid gap-4 sm:grid-cols-2">
					<div class="space-y-1.5">
						<Label for="agent-token-scopes">Access</Label>
						<Select.Root type="single" bind:value={scopes} disabled={isCreating}>
							<Select.Trigger id="agent-token-scopes" class="min-h-11 w-full">
								{SCOPE_LABELS[scopes]}
							</Select.Trigger>
							<Select.Content>
								{#each Object.entries(SCOPE_LABELS) as [value, label] (value)}
									<Select.Item {value} {label} />
								{/each}
							</Select.Content>
						</Select.Root>
					</div>
					<div class="space-y-1.5">
						<Label for="agent-token-expiry">Expires in</Label>
						<Select.Root
							type="single"
							value={String(expiresInDays)}
							onValueChange={(value) => (expiresInDays = Number(value))}
							disabled={isCreating}
						>
							<Select.Trigger id="agent-token-expiry" class="min-h-11 w-full">
								{expiresInDays} days
							</Select.Trigger>
							<Select.Content>
								{#each EXPIRY_DAYS as days (days)}
									<Select.Item value={String(days)} label={`${days} days`} />
								{/each}
							</Select.Content>
						</Select.Root>
					</div>
				</div>
				<p class="text-muted-foreground text-sm" aria-live="polite">Can {SCOPE_REACH[scopes]}.</p>
				<div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-start">
					<Button
						type="button"
						variant="ghost"
						size="sm"
						class="min-h-11 w-full sm:w-auto"
						disabled={isCreating}
						onclick={closePanel}
					>
						Cancel
					</Button>
					<Button type="submit" size="sm" class="min-h-11 w-full sm:w-auto" disabled={isCreating}>
						{isCreating ? 'Creating...' : 'Create'}
					</Button>
				</div>
			</form>
		{/if}

		<!-- Hidden with Add, so a revoke always has a button to give the focus to. -->
		{#if !isFormOpen && !newToken && tokens.length > 0}
			<ul class="space-y-2">
				{#each tokens as token (token.id)}
					<li
						class="flex items-center justify-between gap-2 rounded-xl border border-border/60 p-3"
					>
						<div class="min-w-0 space-y-1">
							<p class="text-sm font-medium break-words">{token.name}</p>
							<p class="text-muted-foreground text-xs">
								{SCOPE_LABELS[token.scopes]} · {token.tokenPrefix}...
							</p>
							<p class="text-muted-foreground text-xs">
								{expiryLabel(token)} ·
								{token.lastUsedAt ? `Used ${formatDate(token.lastUsedAt)}` : 'Never used'}
							</p>
						</div>
						<Button
							type="button"
							variant="ghost"
							size="sm"
							class="min-h-11 shrink-0"
							aria-label="{isExpired(token) ? 'Remove' : 'Revoke'} {token.name}"
							onclick={() => askRevoke(token)}
						>
							{isExpired(token) ? 'Remove' : 'Revoke'}
						</Button>
					</li>
				{/each}
			</ul>
		{:else if !isFormOpen && !newToken}
			<ListEmptyState message="No tokens yet." icon={KeyRound} />
		{/if}
	</Card.Content>
</Card.Root>

<ResponsiveModal
	open={revokeTarget !== null}
	onOpenChange={(open) => {
		if (!open) revokeTarget = null;
	}}
	onOpenChangeComplete={(open) => {
		// After a revoke, the button that opened this is gone.
		if (open || !isRevoked) return;
		isRevoked = false;
		addButton?.focus();
	}}
	title={isRemoval ? 'Remove token' : 'Revoke token'}
	description={isRemoval ? 'It already expired. This takes it off the list.' : 'It stops working right away.'}
	showCloseButton={false}
	contentClass="sm:max-w-lg"
>
	<p class="text-sm font-medium break-words">{revokeTarget?.name}</p>
	{#snippet footer()}
		<Button
			variant="outline"
			class="min-h-11"
			disabled={isRevoking}
			onclick={() => (revokeTarget = null)}
		>
			Cancel
		</Button>
		<Button
			variant="destructive"
			class="min-h-11"
			disabled={isRevoking}
			onclick={() => void handleRevoke()}
		>
			{#if isRemoval}
				{isRevoking ? 'Removing...' : 'Remove'}
			{:else}
				{isRevoking ? 'Revoking...' : 'Revoke'}
			{/if}
		</Button>
	{/snippet}
</ResponsiveModal>
