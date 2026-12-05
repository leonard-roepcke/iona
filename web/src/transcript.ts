export type Speaker = "user" | "bot";

export type TranscriptEntry = {
  readonly id: number;
  readonly speaker: Speaker;
  readonly text: string;
  readonly interim: string;
  readonly open: boolean;
};

export type Transcript = {
  readonly entries: readonly TranscriptEntry[];
  readonly nextId: number;
};

export type TranscriptEvent =
  | { type: "user-input"; text: string; final: boolean }
  | { type: "bot-output"; text: string }
  | { type: "bot-turn-ended" }
  | { type: "clear" };

export const EMPTY_TRANSCRIPT: Transcript = { entries: [], nextId: 1 };

export function reduceTranscript(transcript: Transcript, event: TranscriptEvent): Transcript {
  switch (event.type) {
    case "user-input":
      return applyUserInput(transcript, event.text, event.final);
    case "bot-output":
      return applyBotOutput(transcript, event.text);
    case "bot-turn-ended":
      return closeSpeaker(transcript, "bot");
    case "clear":
      return EMPTY_TRANSCRIPT;
  }
}

export function entryText(entry: TranscriptEntry): string {
  return joinText(entry.text, entry.interim);
}

function applyUserInput(transcript: Transcript, text: string, final: boolean): Transcript {
  const cleaned = text.trim();
  if (cleaned === "") {
    return transcript;
  }
  const current = openEntry(transcript, "user");
  const base = current ?? newEntry(transcript.nextId, "user");
  const updated: TranscriptEntry = final
    ? { ...base, text: joinText(base.text, cleaned), interim: "" }
    : { ...base, interim: cleaned };
  return current === null ? appendEntry(transcript, updated) : replaceLast(transcript, updated);
}

function applyBotOutput(transcript: Transcript, text: string): Transcript {
  const cleaned = text.trim();
  if (cleaned === "") {
    return transcript;
  }
  const current = openEntry(transcript, "bot");
  if (current === null) {
    const created = { ...newEntry(transcript.nextId, "bot"), text: cleaned };
    return appendEntry(closeSpeaker(transcript, "user"), created);
  }
  return replaceLast(transcript, { ...current, text: joinText(current.text, cleaned) });
}

function openEntry(transcript: Transcript, speaker: Speaker): TranscriptEntry | null {
  const last = transcript.entries.at(-1);
  if (last === undefined || last.speaker !== speaker || !last.open) {
    return null;
  }
  return last;
}

function closeSpeaker(transcript: Transcript, speaker: Speaker): Transcript {
  const entries = transcript.entries.map((entry) =>
    entry.speaker === speaker && entry.open ? closeEntry(entry) : entry,
  );
  return { ...transcript, entries };
}

function closeEntry(entry: TranscriptEntry): TranscriptEntry {
  return { ...entry, text: entryText(entry), interim: "", open: false };
}

function newEntry(id: number, speaker: Speaker): TranscriptEntry {
  return { id, speaker, text: "", interim: "", open: true };
}

function appendEntry(transcript: Transcript, entry: TranscriptEntry): Transcript {
  return { entries: [...transcript.entries, entry], nextId: transcript.nextId + 1 };
}

function replaceLast(transcript: Transcript, entry: TranscriptEntry): Transcript {
  return { ...transcript, entries: [...transcript.entries.slice(0, -1), entry] };
}

function joinText(first: string, second: string): string {
  if (first === "") {
    return second;
  }
  if (second === "") {
    return first;
  }
  return `${first} ${second}`;
}
