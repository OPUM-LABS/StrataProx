import { Layers, ShieldCheck, Network, HardDrive, ClipboardList } from 'lucide-react';
import { APP_NAME, APP_TAGLINE } from './lib/appInfo.ts';

const milestones = [
  { icon: Layers, label: 'Cluster & Compute' },
  { icon: Network, label: 'Networking' },
  { icon: HardDrive, label: 'Storage Architecture' },
  { icon: ClipboardList, label: 'Backup & Operations' },
];

export default function App() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center gap-3 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
        <img src="./favicon.svg" alt="" className="h-8 w-8" />
        <div>
          <h1 className="text-lg font-semibold tracking-tight">{APP_NAME}</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">{APP_TAGLINE}</p>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-6 px-6 py-12">
        <div className="flex items-center gap-2 text-accent-400">
          <ShieldCheck className="h-5 w-5" aria-hidden />
          <span className="font-mono text-sm">scaffold ready · M1</span>
        </div>
        <h2 className="text-3xl font-semibold tracking-tight">
          Plan, validate and document your Proxmox VE deployment.
        </h2>
        <ol className="grid gap-3 sm:grid-cols-2">
          {milestones.map(({ icon: Icon, label }, i) => (
            <li
              key={label}
              className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900"
            >
              <span className="font-mono text-xs text-slate-500">{i + 1}</span>
              <Icon className="h-4 w-4 text-accent-400" aria-hidden />
              <span className="text-sm">{label}</span>
            </li>
          ))}
        </ol>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          The wizard, rule engine and generators arrive in the next milestones.
        </p>
      </main>
    </div>
  );
}
