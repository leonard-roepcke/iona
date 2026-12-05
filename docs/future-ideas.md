# Future ideas

Ideas for Iona that are not planned yet. Nothing here is implemented.

## Hand tracking

Control Iona and the smart home with hand gestures in addition to voice.

- **What:** the camera (laptop webcam or phone) tracks hand landmarks locally, e.g. with
  MediaPipe Hands in the browser. Simple gestures become actions:
  - open palm → mute / unmute Iona
  - pinch → start or end a call
  - point + voice ("turn that on") → pick a device by pointing at it
  - swipe → skip or interrupt Iona's answer
- **Why:** faster than speaking for short commands, works when it is loud, and pairs well
  with voice ("that one" + pointing).
- **How it could fit in:**
  - Runs in the web UI (and the Android app's WebView), fully on-device; no video is sent
    to the server.
  - Gestures are sent to the server as small RTVI client messages
    (e.g. `{"type": "gesture", "name": "pinch"}`).
  - The server maps gestures to existing tools/capabilities (mute, `end_call`,
    `set_device_power`), so no new agent logic is needed for the basics.
  - Off by default, enabled in settings; the camera only runs while a call is active.
- **Open questions:** reliable gesture detection in poor light, avoiding accidental
  triggers, how to map pointing directions to real devices in a room.

## More ideas

Add new ideas below with the same structure: what, why, how it could fit in, open questions.
