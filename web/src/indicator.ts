export type IndicatorState =
  | "idle"
  | "connecting"
  | "listening"
  | "user-speaking"
  | "bot-speaking"
  | "thinking"
  | "ended"
  | "error";

export type IndicatorEvent =
  | "connect-requested"
  | "ready"
  | "user-started-speaking"
  | "user-stopped-speaking"
  | "bot-started-speaking"
  | "bot-stopped-speaking"
  | "call-ended"
  | "failed"
  | "disconnected";

export type EndedBy = "user" | "agent";

const LABELS: Record<IndicatorState, string> = {
  idle: "Ready when you are",
  connecting: "Connecting…",
  listening: "Listening",
  "user-speaking": "You are speaking",
  "bot-speaking": "Iona is speaking",
  thinking: "Thinking…",
  ended: "Call ended",
  error: "Something went wrong",
};

const CONVERSATION_TRANSITIONS: Partial<Record<IndicatorEvent, IndicatorState>> = {
  ready: "listening",
  "user-started-speaking": "user-speaking",
  "user-stopped-speaking": "thinking",
  "bot-started-speaking": "bot-speaking",
  "bot-stopped-speaking": "listening",
};

const RESTING_STATES: ReadonlySet<IndicatorState> = new Set(["idle", "ended", "error"]);

export function reduceIndicator(state: IndicatorState, event: IndicatorEvent): IndicatorState {
  if (event === "disconnected") {
    return "idle";
  }
  if (event === "failed") {
    return "error";
  }
  if (event === "connect-requested") {
    return isResting(state) ? "connecting" : state;
  }
  if (isResting(state)) {
    return state;
  }
  if (event === "call-ended") {
    return "ended";
  }
  if (state === "connecting" && event !== "ready") {
    return state;
  }
  if (event === "user-stopped-speaking" && state !== "user-speaking") {
    return state;
  }
  return CONVERSATION_TRANSITIONS[event] ?? state;
}

export function indicatorLabel(state: IndicatorState, endedBy: EndedBy | null = null): string {
  if (state === "ended" && endedBy === "agent") {
    return "Iona ended the call";
  }
  return LABELS[state];
}

export function isResting(state: IndicatorState): boolean {
  return RESTING_STATES.has(state);
}

export function isConversationActive(state: IndicatorState): boolean {
  return !isResting(state) && state !== "connecting";
}
