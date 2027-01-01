import { createContext } from "react";
import type { TimelineActions, TimelineMeta, TimelineState } from "./TimelineProvider";

export interface TimelineContextValue {
  state: TimelineState;
  actions: TimelineActions;
  meta: TimelineMeta;
}

// Keep the context object in a leaf module so Vite HMR can update the provider
// implementation without splitting consumers and providers into different
// context identities during an editor session.
export const TimelineContext = createContext<TimelineContextValue | null>(null);
