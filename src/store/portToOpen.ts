import { create } from 'zustand';

interface PortToOpen {
  /** A port of a server that was chosen elsewhere, such as beside the design check. */
  port: { node: number; ref: string } | null;
  ask: (port: PortToOpen['port']) => void;
}

/** The pictures of the servers' ports open it as soon as they are there. */
export const usePortToOpen = create<PortToOpen>()((set) => ({
  port: null,
  ask: (port) => set({ port }),
}));
