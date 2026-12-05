from collections.abc import Callable
from typing import Generic, TypeVar

from iona.config import Settings

Product = TypeVar("Product")
Factory = Callable[[Settings], Product]


class UnknownProviderError(ValueError):
    pass


class ProviderRegistry(Generic[Product]):
    def __init__(self, kind: str) -> None:
        self.kind = kind
        self._factories: dict[str, Factory[Product]] = {}

    def register(self, name: str) -> Callable[[Factory[Product]], Factory[Product]]:
        def decorator(factory: Factory[Product]) -> Factory[Product]:
            self._factories[name] = factory
            return factory

        return decorator

    def names(self) -> list[str]:
        return sorted(self._factories)

    def create(self, name: str, settings: Settings) -> Product:
        factory = self._factories.get(name)
        if factory is None:
            available = ", ".join(self.names()) or "none"
            raise UnknownProviderError(
                f"Unknown {self.kind} provider '{name}'. Available: {available}"
            )
        return factory(settings)

    def __contains__(self, name: object) -> bool:
        return name in self._factories
