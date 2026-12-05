export type AppError =
  | { kind: "invalid-url"; reason: string }
  | { kind: "server-unreachable"; url: string }
  | { kind: "mic-denied" }
  | { kind: "mic-unavailable"; detail: string }
  | { kind: "connection-failed"; detail: string }
  | { kind: "connection-lost" }
  | { kind: "server-error"; detail: string };

const MIC_DENIED_NAMES = new Set(["NotAllowedError", "PermissionDeniedError", "SecurityError"]);
const MIC_MISSING_NAMES = new Set(["NotFoundError", "NotReadableError", "OverconstrainedError"]);

export function errorMessage(error: AppError): string {
  switch (error.kind) {
    case "invalid-url":
      return error.reason;
    case "server-unreachable":
      return `Iona server not reachable — start it with \`uv run iona\` (tried ${error.url}).`;
    case "mic-denied":
      return "Microphone access was denied. Allow the microphone for this page in your browser settings and connect again.";
    case "mic-unavailable":
      return `No usable microphone found${suffix(error.detail)}.`;
    case "connection-failed":
      return `Could not connect to Iona${suffix(error.detail)}.`;
    case "connection-lost":
      return "Connection to Iona was lost. Check that the server is still running and connect again.";
    case "server-error":
      return `Iona reported an error${suffix(error.detail)}.`;
  }
}

export function classifyConnectError(error: unknown): AppError {
  const name = readField(error, "name");
  const type = readField(error, "type");
  if (type === "permissions" || MIC_DENIED_NAMES.has(name)) {
    return { kind: "mic-denied" };
  }
  if (type === "not-found" || type === "in-use" || MIC_MISSING_NAMES.has(name)) {
    return { kind: "mic-unavailable", detail: readField(error, "message") };
  }
  return { kind: "connection-failed", detail: describeUnknown(error) };
}

export function describeUnknown(error: unknown): string {
  if (typeof error === "string") {
    return error;
  }
  const message = readField(error, "message");
  if (message !== "") {
    return message;
  }
  return readNestedMessage(error);
}

function readNestedMessage(error: unknown): string {
  if (typeof error !== "object" || error === null || !("data" in error)) {
    return "";
  }
  const data = (error as { data: unknown }).data;
  if (typeof data === "string") {
    return data;
  }
  return readField(data, "message") || readField(data, "error");
}

function readField(value: unknown, field: string): string {
  if (typeof value !== "object" || value === null || !(field in value)) {
    return "";
  }
  const raw = (value as Record<string, unknown>)[field];
  return typeof raw === "string" ? raw : "";
}

function suffix(detail: string): string {
  const cleaned = detail.trim().replace(/\.$/, "");
  return cleaned === "" ? "" : `: ${cleaned}`;
}
