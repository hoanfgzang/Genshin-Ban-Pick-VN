from __future__ import annotations

import json
from functools import lru_cache
from typing import Any

from .core.config import WEB_DATA_DIR
from .services.traveler import build_traveler_element_characters

_dynamic_characters: list[dict[str, Any]] = []


def set_dynamic_characters(chars: list[dict[str, Any]]) -> None:
    global _dynamic_characters
    _dynamic_characters = list(chars)
    clear_catalog_cache()


def get_dynamic_characters() -> list[dict[str, Any]]:
    return list(_dynamic_characters)


@lru_cache
def get_characters() -> list[dict[str, Any]]:
    path = WEB_DATA_DIR / "characters.json"
    with path.open("r", encoding="utf-8") as f:
        static_chars: list[dict[str, Any]] = json.load(f)
    if not _dynamic_characters:
        return static_chars
    seen_slugs = {c["slug"] for c in static_chars}
    seen_ids = {str(c["id"]) for c in static_chars}
    merged = list(static_chars)
    for c in _dynamic_characters:
        if c["slug"] not in seen_slugs and str(c["id"]) not in seen_ids:
            merged.append(c)
            seen_slugs.add(c["slug"])
            seen_ids.add(str(c["id"]))
    return merged


@lru_cache
def get_traveler_element_characters() -> list[dict[str, Any]]:
    return build_traveler_element_characters()


@lru_cache
def get_character_map() -> dict[str, dict[str, Any]]:
    chars = {c["slug"]: c for c in get_characters()}
    for c in get_traveler_element_characters():
        chars[c["slug"]] = c
    return chars


def get_character(slug: str) -> dict[str, Any] | None:
    return get_character_map().get(slug)


@lru_cache
def get_weapons() -> list[dict[str, Any]]:
    path = WEB_DATA_DIR / "weapons.json"
    if not path.exists():
        return []
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


@lru_cache
def get_weapon_map() -> dict[str, dict[str, Any]]:
    return {w["slug"]: w for w in get_weapons()}


def get_weapon(slug: str) -> dict[str, Any] | None:
    return get_weapon_map().get(slug)


def clear_catalog_cache() -> None:
    get_characters.cache_clear()
    get_traveler_element_characters.cache_clear()
    get_character_map.cache_clear()
    get_weapons.cache_clear()
    get_weapon_map.cache_clear()
