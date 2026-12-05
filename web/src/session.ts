import {
  type BotOutputData,
  type DeviceError,
  type Participant,
  PipecatClient,
  type RTVIEventCallbacks,
  type RTVIMessage,
  type UserInputData,
} from "@pipecat-ai/client-js";
import { SmallWebRTCTransport } from "@pipecat-ai/small-webrtc-transport";
import { type AppError, classifyConnectError, describeUnknown } from "./errors";
import { isBotAudioTrack, shouldShowBotOutput, shouldShowUserInput } from "./events";
import type { IndicatorEvent } from "./indicator";
import { offerUrl } from "./url";
import { offerRequestData } from "./voices";

export type SessionHandlers = {
  onIndicator: (event: IndicatorEvent) => void;
  onUserInput: (text: string, final: boolean) => void;
  onBotText: (text: string) => void;
  onBotTurnEnded: () => void;
  onBotTrack: (track: MediaStreamTrack) => void;
  onDisconnected: () => void;
  onError: (error: AppError) => void;
  onUserLevel: (level: number) => void;
  onBotLevel: (level: number) => void;
  onServerMessage: (message: unknown) => void;
};

export type Session = {
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  setMicEnabled: (enabled: boolean) => void;
  isMicEnabled: () => boolean;
};

export function createSession(
  serverUrl: string,
  voiceId: string | null,
  handlers: SessionHandlers,
): Session {
  const client = new PipecatClient({
    transport: new SmallWebRTCTransport(),
    enableMic: true,
    enableCam: false,
    callbacks: buildCallbacks(handlers),
  });
  return {
    connect: async () => {
      const requestData = offerRequestData(voiceId);
      const endpoint = offerUrl(serverUrl);
      await client.connect({ webrtcRequestParams: requestData ? { endpoint, requestData } : { endpoint } });
    },
    disconnect: () => client.disconnect(),
    setMicEnabled: (enabled) => client.enableMic(enabled),
    isMicEnabled: () => client.isMicEnabled,
  };
}

function buildCallbacks(handlers: SessionHandlers): RTVIEventCallbacks {
  return {
    onBotReady: () => handlers.onIndicator("ready"),
    onDisconnected: () => handlers.onDisconnected(),
    onUserStartedSpeaking: () => handlers.onIndicator("user-started-speaking"),
    onUserStoppedSpeaking: () => handlers.onIndicator("user-stopped-speaking"),
    onBotStartedSpeaking: () => handlers.onIndicator("bot-started-speaking"),
    onBotStoppedSpeaking: () => {
      handlers.onIndicator("bot-stopped-speaking");
      handlers.onBotTurnEnded();
    },
    onUserInput: (data: UserInputData) => forwardUserInput(handlers, data),
    onBotOutput: (data: BotOutputData) => forwardBotOutput(handlers, data),
    onTrackStarted: (track: MediaStreamTrack, participant?: Participant) =>
      forwardTrack(handlers, track, participant),
    onDeviceError: (error: DeviceError) => handlers.onError(classifyConnectError(error)),
    onError: (message: RTVIMessage) =>
      handlers.onError({ kind: "server-error", detail: describeUnknown(message) }),
    onClientUserAudioLevel: (level: number) => handlers.onUserLevel(level),
    onClientBotAudioLevel: (level: number) => handlers.onBotLevel(level),
    onServerMessage: (message: unknown) => handlers.onServerMessage(message),
  };
}

function forwardUserInput(handlers: SessionHandlers, data: UserInputData): void {
  if (shouldShowUserInput(data)) {
    handlers.onUserInput(data.text, data.final);
  }
}

function forwardBotOutput(handlers: SessionHandlers, data: BotOutputData): void {
  if (shouldShowBotOutput(data)) {
    handlers.onBotText(data.text);
  }
}

function forwardTrack(
  handlers: SessionHandlers,
  track: MediaStreamTrack,
  participant?: Participant,
): void {
  if (isBotAudioTrack(track.kind, participant)) {
    handlers.onBotTrack(track);
  }
}
