import { formatDuration } from "./ending";
import { type EndedBy, type IndicatorState, isConversationActive } from "./indicator";

export type MicView = {
  status: "off" | "live" | "muted";
  label: string;
  pressed: boolean;
  disabled: boolean;
};

export type CallAction = "start" | "cancel" | "end";

export type CallView = {
  label: string;
  action: CallAction;
};

export type DetailFacts = {
  providers: string | null;
  voice: string | null;
  elapsedMs: number;
  endedBy: EndedBy | null;
  serverLabel: string;
};

export function micView(connected: boolean, micEnabled: boolean): MicView {
  if (!connected) {
    return { status: "off", label: "Microphone off", pressed: false, disabled: true };
  }
  if (micEnabled) {
    return { status: "live", label: "Mute microphone", pressed: false, disabled: false };
  }
  return { status: "muted", label: "Unmute microphone", pressed: true, disabled: false };
}

export function callView(state: IndicatorState): CallView {
  if (state === "idle") {
    return { label: "Start call", action: "start" };
  }
  if (state === "ended") {
    return { label: "Call again", action: "start" };
  }
  if (state === "error") {
    return { label: "Try again", action: "start" };
  }
  if (state === "connecting") {
    return { label: "Cancel", action: "cancel" };
  }
  return { label: "End call", action: "end" };
}

export function statusDetail(state: IndicatorState, facts: DetailFacts): string {
  if (isConversationActive(state)) {
    return joinParts([formatDuration(facts.elapsedMs), facts.voice, facts.providers]);
  }
  if (state === "connecting") {
    return `Reaching ${facts.serverLabel}`;
  }
  if (state === "ended") {
    const who = facts.endedBy === "agent" ? "Iona wrapped up" : "You hung up";
    return `${who} after ${formatDuration(facts.elapsedMs)}`;
  }
  if (state === "error") {
    return "";
  }
  const idle = joinParts([facts.voice, facts.providers]);
  return idle === "" ? "Start a call and just talk" : idle;
}

export function serverLabel(serverUrl: string): string {
  try {
    const parsed = new URL(serverUrl);
    return `${parsed.host}${parsed.pathname === "/" ? "" : parsed.pathname}`;
  } catch {
    return serverUrl;
  }
}

function joinParts(parts: readonly (string | null)[]): string {
  return parts.filter((part): part is string => part !== null && part !== "").join("  ·  ");
}
