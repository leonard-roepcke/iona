# Using Iona from your phone (Tailscale)

Browsers only allow microphone access on `https://` pages (or `localhost`). To talk to Iona from
another device, give your Iona server an HTTPS address. The simplest private way is
[Tailscale](https://tailscale.com): it connects your own devices in a private network and
`tailscale serve` provides a trusted HTTPS certificate. Nothing is exposed to the public internet.

## 1. Laptop (the machine running Iona)

Arch Linux example:

```bash
sudo pacman -S --needed tailscale
sudo systemctl enable --now tailscaled
sudo tailscale up --operator="$USER"
```

`--operator` lets your user run `tailscale serve` without sudo. Log in with the link it prints.

Then publish Iona inside your tailnet:

```bash
tailscale serve --bg 7860
```

The first time, Tailscale may print a link to enable **HTTPS certificates** and **MagicDNS**
for your tailnet. Open it, enable both, then run the command again. It prints your address,
for example `https://my-laptop.tail1234.ts.net`.

`--bg` keeps the setting across reboots. Stop it with `tailscale serve --https=443 off`.

## 2. Phone

1. Install the Tailscale app and log in with the same account.
2. Start Iona on the laptop: `uv run iona`.
3. Open your `https://...ts.net` address in the phone browser, or enter it in the Iona Android
   app (see [android.md](android.md)).
4. Allow microphone access and press **Connect**.

## How it works

- `tailscale serve` terminates HTTPS and forwards to `127.0.0.1:7860`, so the Iona server keeps
  listening only on localhost.
- The web UI is served from the same address, so it connects to its own origin by default.
- The voice audio (WebRTC) travels directly between phone and laptop over the Tailscale network.

## Troubleshooting

- **Page does not load:** check that Tailscale is connected on both devices (`tailscale status`)
  and that `uv run iona` is running.
- **Connects but no audio:** both devices need Tailscale running; WebRTC uses their Tailscale
  addresses. Check the server log for `Connection state changed to: connected`.
- **Microphone blocked:** you opened an `http://` address. Use the `https://...ts.net` one.
