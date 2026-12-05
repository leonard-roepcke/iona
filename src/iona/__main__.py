import argparse

from iona.config import Settings, load_settings


def parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="iona", description="Run the Iona voice agent server.")
    parser.add_argument("--host", default=None, help="Host to bind (default from config).")
    parser.add_argument("--port", type=int, default=None, help="Port to bind (default 7860).")
    parser.add_argument(
        "--config",
        default=None,
        help="Path to a TOML config file (default: $IONA_CONFIG or ./config.toml).",
    )
    return parser.parse_args(argv)


def apply_cli_overrides(settings: Settings, args: argparse.Namespace) -> Settings:
    updates = {
        key: value for key, value in (("host", args.host), ("port", args.port)) if value is not None
    }
    server = settings.server.model_copy(update=updates)
    return settings.model_copy(update={"server": server})


def main(argv: list[str] | None = None) -> None:
    args = parse_args(argv)
    settings = apply_cli_overrides(load_settings(args.config), args)

    import uvicorn

    from iona.server import create_app

    app = create_app(settings, preload_models=True)
    uvicorn.run(app, host=settings.server.host, port=settings.server.port)


if __name__ == "__main__":
    main()
