# Security Policy

> [!WARNING]
> This project was largely written by AI (Claude Code by Anthropic). It has not been professionally audited. Use it at your own risk.

## Secrets

- Never commit API keys or your `.env` file. `.env` is listed in `.gitignore`.
- Put secrets (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`) only in `.env` or environment variables, never in `config.toml`.
- `.env.example` contains placeholders only. If you accidentally commit a key, revoke it at the provider immediately; removing it from git history is not enough.

## Network exposure

- The server binds to `127.0.0.1:7860` by default and is only reachable from your own machine.
- The server has **no authentication**. Anyone who can reach it can start a voice session and use your LLM API key, and later control your smart home devices through tools. **Do not expose it to the internet** and do not bind it to `0.0.0.0` on untrusted networks.
- CORS is restricted to the origins in `server.cors_origins` (by default the GitHub Pages UI and local development origins). The Private Network Access header is only sent to allowed origins. Only add origins you control.

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub security advisories:

1. Go to <https://github.com/leonard-roepcke/iona/security/advisories/new>.
2. Describe the issue, affected versions or commits, and steps to reproduce.

Please do not open public issues for security problems. This is a personal hobby project, so responses are best effort.

## Supported versions

Only the latest commit on `main` receives fixes.
