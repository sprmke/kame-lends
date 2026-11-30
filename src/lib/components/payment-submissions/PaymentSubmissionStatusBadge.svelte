<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { cn } from '$lib/utils';
	import type { PaymentSubmissionStatus } from '$lib/loan-payment-submissions/state';

	interface Props {
		status: PaymentSubmissionStatus | string;
		class?: string;
	}

	let { status, class: className }: Props = $props();

	const config = $derived.by(() => {
		switch (status) {
			case 'pending':
				return { label: 'Pending', variant: 'secondary' as const };
			case 'confirmed':
				return { label: 'Confirmed', variant: 'default' as const };
			case 'rejected':
				return { label: 'Rejected', variant: 'destructive' as const };
			case 'withdrawn':
				return { label: 'Withdrawn', variant: 'outline' as const };
			default:
				return { label: String(status), variant: 'secondary' as const };
		}
	});
</script>

<Badge variant={config.variant} class={cn('text-[10px]', className)}>
	{config.label}
</Badge>