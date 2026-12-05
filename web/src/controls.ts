import type { IndicatorState } from "./indicator";

export type MicView = {
  status: "off" | "live" | "muted";
  label: string;
  buttonLabel: string;
  pressed: boolean;
  disabled: boolean;
};

export type ConnectView = {
  label: string;
  disabled: boolean;
  inputDisabled: boolean;
};

export function micView(connected: boolean, micEnabled: boolean): MicView {
  if (!connected) {
    return {
      status: "off",
      label: "Microphone off",
      buttonLabel: "Mute",
      pressed: false,
      disabled: true,
    };
  }
  if (micEnabled) {
    return { status: "live", label: "Mic live", buttonLabel: "Mute", pressed: false, disabled: false };
  }
  return { status: "muted", label: "Mic muted", buttonLabel: "Unmute", pressed: true, disabled: false };
}

export function connectView(state: IndicatorState): ConnectView {
  if (state === "idle") {
    return { label: "Connect", disabled: false, inputDisabled: false };
  }
  if (state === "connecting") {
    return { label: "Cancel", disabled: false, inputDisabled: true };
  }
  return { label: "Disconnect", disabled: false, inputDisabled: true };
}
