import type { IndicatorState } from "./indicator";

export type DisconnectOutcome = "ignore" | "ended-by-agent" | "connection-lost";

export type DisconnectFacts = {
  state: IndicatorState;
  agentAnnounced: boolean;
  serverHealthy: boolean;
};

export const CALL_ENDED_TYPE = "call-ended";

export function parseCallEnded(message: unknown): { reason: string } | null {
  if (typeof message !== "object" || message === null) {
    return null;
  }
  const record = message as Record<string, unknown>;
  if (record.type !== CALL_ENDED_TYPE) {
    return null;
  }
  return { reason: typeof record.reason === "string" ? record.reason : "agent" };
}

export function needsHealthProbe(state: IndicatorState, agentAnnounced: boolean): boolean {
  return state !== "connecting" && !agentAnnounced;
}

export function classifyDisconnect(facts: DisconnectFacts): DisconnectOutcome {
  if (facts.state === "connecting" || facts.state === "idle") {
    return "ignore";
  }
  if (facts.state === "ended" || facts.state === "error") {
    return "ignore";
  }
  if (facts.agentAnnounced || facts.serverHealthy) {
    return "ended-by-agent";
  }
  return "connection-lost";
}

export function formatDuration(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const paddedSeconds = String(seconds).padStart(2, "0");
  if (hours === 0) {
    return `${minutes}:${paddedSeconds}`;
  }
  return `${hours}:${String(minutes).padStart(2, "0")}:${paddedSeconds}`;
}
