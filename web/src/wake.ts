type Sentinel = { release: () => Promise<void> };
type WakeLockApi = { request: (type: "screen") => Promise<Sentinel> };

export async function acquireWakeLock(navigatorLike: Navigator): Promise<Sentinel | null> {
  const api = (navigatorLike as Navigator & { wakeLock?: WakeLockApi }).wakeLock;
  if (api === undefined) {
    return null;
  }
  try {
    return await api.request("screen");
  } catch {
    return null;
  }
}

export function vibrate(navigatorLike: Navigator, durationMs: number): void {
  if (typeof navigatorLike.vibrate !== "function") {
    return;
  }
  try {
    navigatorLike.vibrate(durationMs);
  } catch {
    return;
  }
}
