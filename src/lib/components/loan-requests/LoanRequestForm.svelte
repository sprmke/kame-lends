<script lang="ts">
	import { goto } from '$app/navigation';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import * as Select from '$lib/components/ui/select';
	import SearchableSelect from '$lib/components/common/SearchableSelect.svelte';
	import FormActions from '$lib/components/common/FormActions.svelte';
	import { LOAN_TYPES, INTEREST_TYPES } from '$lib/schemas/loan';
	import { toLocalDateString } from '$lib/date-utils';
	import { toast } from '$lib/toast';
	import type { LoanRequestTarget } from '$lib/server/loan-requests/access';

	type ExistingRequest = {
		id: number;
		version: number;
		workspaceOwnerUserId: string;
		groupId: number | null;
		loanName: string;
		type: string;
		dueDate: string | Date;
		requestedAmount: string;
		proposedInterestType: string;
		proposedInterestRate: string;
		notes: string | null;
		payload: { borrowerMessage?: string | null };
	};

	interface Props {
		existing?: ExistingRequest | null;
		/** When set, target cannot change (group hub). */
		lockedGroupId?: number | null;
		onSuccess?: (requestId: number) => void | Promise<void>;
		onCancel?: () => void;
	}

	let { existing = null, lockedGroupId = null, onSuccess, onCancel }: Props = $props();

	let targets = $state<LoanRequestTarget[]>([]);
	let loadingTargets = $state(true);
	let isSubmitting = $state(false);

	let targetKey = $state('');
	let loanName = $state('');
	let loanType = $state<string>(LOAN_TYPES[0]);
	let amount = $state('');
	let dueDate = $state(toLocalDateString(new Date(Date.now() + 30 * 86_400_000)));
	let interestType = $state<'rate' | 'fixed'>('rate');
	let interestRate = $state('10');
	let message = $state('');

	$effect(() => {
		if (existing) {
			targetKey = existing.groupId
				? `${existing.workspaceOwnerUserId}:${existing.groupId}`
				: `${existing.workspaceOwnerUserId}:`;
			loanName = existing.loanName;
			loanType = existing.type;
			amount = String(existing.requestedAmount);
			dueDate = toLocalDateString(new Date(existing.dueDate));
			interestType = existing.proposedInterestType as 'rate' | 'fixed';
			interestRate = String(existing.proposedInterestRate);
			message = existing.payload?.borrowerMessage ?? '';
		}
	});

	$effect(() => {
		let active = true;
		loadingTargets = true;
		fetch('/api/loan-requests/targets')
			.then((r) => r.json())
			.then((data) => {
				if (!active || !Array.isArray(data)) return;
				targets = data;
				if (!targetKey && lockedGroupId != null) {
					const match = data.find(
						(t: LoanRequestTarget) => t.groupId === lockedGroupId
					);
					if (match) {
						targetKey = `${match.workspaceOwnerUserId}:${match.groupId}`;
					}
				}
				if (!targetKey && data[0]) {
					const t = data[0] as LoanRequestTarget;
					targetKey = t.groupId
						? `${t.workspaceOwnerUserId}:${t.groupId}`
						: `${t.workspaceOwnerUserId}:`;
				}
			})
			.catch(() => toast.error('Could not load lenders.'))
			.finally(() => {
				if (active) loadingTargets = false;
			});
		return () => {
			active = false;
		};
	});

	const targetOptions = $derived(
		targets.map((t) => ({
			value: t.groupId
				? `${t.workspaceOwnerUserId}:${t.groupId}`
				: `${t.workspaceOwnerUserId}:`,
			label: t.groupName
				? `${t.workspaceOwnerName ?? 'Lender'} · ${t.groupName}`
				: (t.workspaceOwnerName ?? 'Lender')
		}))
	);

	const selectedTarget = $derived(
		targets.find((t) => {
			const key = t.groupId
				? `${t.workspaceOwnerUserId}:${t.groupId}`
				: `${t.workspaceOwnerUserId}:`;
			return key === targetKey;
		}) ?? null
	);

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		if (!selectedTarget) {
			toast.error('Pick a lender.');
			return;
		}
		isSubmitting = true;
		try {
			const body = {
				workspaceOwnerUserId: selectedTarget.workspaceOwnerUserId,
				groupId: selectedTarget.groupId,
				loanName: loanName.trim(),
				type: loanType,
				dueDate,
				requestedAmount: Number(amount),
				proposedInterestType: interestType,
				proposedInterestRate: Number(interestRate),
				notes: null,
				payload: { borrowerMessage: message.trim() || null },
				...(existing ? { version: existing.version } : {})
			};
			const idempotencyKey = crypto.randomUUID();
			const url = existing
				? `/api/loan-requests/${existing.id}`
				: '/api/loan-requests';
			const method = existing ? 'PATCH' : 'POST';
			const response = await fetch(url, {
				method,
				headers: {
					'Content-Type': 'application/json',
					'Idempotency-Key': idempotencyKey
				},
				body: JSON.stringify(body)
			});
			const payload = await response.json();
			if (!response.ok) {
				toast.error(payload.error ?? 'Request failed.');
				return;
			}
			const requestId = existing ? existing.id : payload.id;
			toast.success(existing ? 'Request updated.' : 'Request submitted.');
			if (onSuccess) await onSuccess(requestId);
			else await goto(`/loans/requests/${requestId}`);
		} catch {
			toast.error('Request failed.');
		} finally {
			isSubmitting = false;
		}
	}
</script>

<form class="dashboard-stack" onsubmit={handleSubmit}>
	{#if !lockedGroupId}
		<div class="space-y-2">
			<Label for="request-target">Lender</Label>
			<SearchableSelect
				id="request-target"
				options={targetOptions}
				value={targetKey}
				onValueChange={(v) => (targetKey = v)}
				placeholder="Select lender..."
				loading={loadingTargets}
				disabled={Boolean(lockedGroupId) || loadingTargets}
			/>
		</div>
	{/if}

	<div class="space-y-2">
		<Label for="request-name">Loan name</Label>
		<Input id="request-name" bind:value={loanName} required class="min-h-11" />
	</div>

	<div class="space-y-2">
		<Label for="request-type">Type</Label>
		<Select.Root
			type="single"
			value={loanType}
			onValueChange={(v) => {
				if (v) loanType = v;
			}}
		>
			<Select.Trigger id="request-type" class="min-h-11 w-full">
				{loanType}
			</Select.Trigger>
			<Select.Content>
				{#each LOAN_TYPES as type (type)}
					<Select.Item value={type}>{type}</Select.Item>
				{/each}
			</Select.Content>
		</Select.Root>
	</div>

	<div class="grid gap-4 sm:grid-cols-2">
		<div class="space-y-2">
			<Label for="request-amount">Amount</Label>
			<Input
				id="request-amount"
				type="number"
				inputmode="decimal"
				step="0.01"
				min="0"
				bind:value={amount}
				required
				class="min-h-11"
			/>
		</div>
		<div class="space-y-2">
			<Label for="request-due">Due date</Label>
			<Input id="request-due" type="date" bind:value={dueDate} required class="min-h-11" />
		</div>
	</div>

	<div class="grid gap-4 sm:grid-cols-2">
		<div class="space-y-2">
			<Label for="request-interest-type">Interest type</Label>
			<Select.Root
				type="single"
				value={interestType}
				onValueChange={(v) => {
					if (v === 'rate' || v === 'fixed') interestType = v;
				}}
			>
				<Select.Trigger id="request-interest-type" class="min-h-11 w-full">
					{interestType === 'rate' ? 'Rate' : 'Fixed'}
				</Select.Trigger>
				<Select.Content>
					{#each INTEREST_TYPES as type (type)}
						<Select.Item value={type}>
							{type === 'rate' ? 'Rate' : 'Fixed'}
						</Select.Item>
					{/each}
				</Select.Content>
			</Select.Root>
		</div>
		<div class="space-y-2">
			<Label for="request-rate">
				{interestType === 'rate' ? 'Rate %' : 'Fixed amount'}
			</Label>
			<Input
				id="request-rate"
				type="number"
				inputmode="decimal"
				step="0.01"
				bind:value={interestRate}
				class="min-h-11"
			/>
		</div>
	</div>

	<div class="space-y-2">
		<Label for="request-message">Message</Label>
		<Input id="request-message" bind:value={message} class="min-h-11" />
	</div>

	<FormActions
		layout="responsive"
		{isSubmitting}
		submitLabel={isSubmitting ? 'Saving...' : existing ? 'Save' : 'Submit'}
		cancelLabel="Cancel"
		onCancel={() => (onCancel ? onCancel() : goto('/borrowed'))}
	/>
</form>