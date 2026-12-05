export type BotOutputLike = {
  text?: string;
  output_type?: string;
  spoken_status?: string;
};

export type UserInputLike = {
  text?: string;
  final?: boolean;
  input_type?: string;
};

const HIDDEN_OUTPUT_TYPES = new Set([
  "word",
  "token",
  "backchannel",
  "expression_sound",
  "expression_pause",
]);

export function shouldShowBotOutput(data: BotOutputLike): boolean {
  if (typeof data.text !== "string" || data.text.trim() === "") {
    return false;
  }
  if (data.output_type !== undefined && HIDDEN_OUTPUT_TYPES.has(data.output_type)) {
    return false;
  }
  return data.spoken_status === undefined || data.spoken_status === "new";
}

export function shouldShowUserInput(data: UserInputLike): boolean {
  if (typeof data.text !== "string" || data.text.trim() === "") {
    return false;
  }
  return data.input_type === undefined || data.input_type === "transcription";
}

export function isBotAudioTrack(kind: string, participant?: { local?: boolean }): boolean {
  return kind === "audio" && participant?.local !== true;
}
