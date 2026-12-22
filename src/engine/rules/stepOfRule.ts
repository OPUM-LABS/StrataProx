import { stepOfField } from '../../lib/designSteps.ts';
import type { WizardStep } from '../../lib/routes.ts';
import { registry } from '../rulesEngine.ts';

const STEPS = new Map(registry.map((r) => [r.id, stepOfField(r.step, r.field)] as const));

/** The step of the design a check belongs to, also when it found nothing. */
export const stepOfRule = (id: string): WizardStep => STEPS.get(id) ?? 'cluster';
