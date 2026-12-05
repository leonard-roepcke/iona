export type IndicatorState =
  | "idle"
  | "connecting"
  | "listening"
  | "user-speaking"
  | "bot-speaking"
  | "thinking";

export type IndicatorEvent =
  | "connect-requested"
  | "ready"
  | "user-started-speaking"
  | "user-stopped-speaking"
  | "bot-started-speaking"
  | "bot-stopped-speaking"
  | "disconnected";

const LABELS: Record<IndicatorState, string> = {
  idle: "Idle",
  connecting: "Connecting…",
  listening: "Listening",
  "user-speaking": "You are speaking",
  "bot-speaking": "Iona is speaking",
  thinking: "Thinking…",
};

const CONVERSATION_TRANSITIONS: Partial<Record<IndicatorEvent, IndicatorState>> = {
  ready: "listening",
  "user-started-speaking": "user-speaking",
  "user-stopped-speaking": "thinking",
  "bot-started-speaking": "bot-speaking",
  "bot-stopped-speaking": "listening",
};

export function reduceIndicator(state: IndicatorState, event: IndicatorEvent): IndicatorState {
  if (event === "disconnected") {
    return "idle";
  }
  if (event === "connect-requested") {
    return state === "idle" ? "connecting" : state;
  }
  if (state === "idle") {
    return state;
  }
  if (state === "connecting" && event !== "ready") {
    return state;
  }
  if (event === "user-stopped-speaking" && state !== "user-speaking") {
    return state;
  }
  return CONVERSATION_TRANSITIONS[event] ?? state;
}

export function indicatorLabel(state: IndicatorState): string {
  return LABELS[state];
}

export function isConversationActive(state: IndicatorState): boolean {
  return state !== "idle" && state !== "connecting";
}
