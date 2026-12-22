/** Who the plan is passed on to: each needs something else of it. */
export const RECIPIENTS = ['customer', 'sales', 'installer', 'colleague', 'backup'] as const;
export type Recipient = (typeof RECIPIENTS)[number];
