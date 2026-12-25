import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useT } from '../../i18n/index.ts';
import { StepBody } from '../output/PlanSteps.tsx';
import { Fold } from '../ui/Fold.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';

/** The whole move to read before anything is bought; it is ticked off under Operation. */
export function MigrationSteps() {
  const m = useT().wizard.backup.migration;
  const steps = useDeploymentPlan().operate.filter((s) => s.id.startsWith('migrate.'));
  if (steps.length === 0) return null;
  return (
    <div data-section="migration-steps">
      <Fold title={m.stepsTitle(steps.length)} text={m.stepsText}>
        <ol className="flex flex-col gap-5">
          {steps.map((s, i) => (
            <li key={s.key} className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">
                {i + 1}. {s.title}
              </h3>
              <p className="text-sm">
                <InlineCode text={s.detail} />
              </p>
              <StepBody step={s} />
            </li>
          ))}
        </ol>
      </Fold>
    </div>
  );
}
