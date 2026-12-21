from __future__ import annotations

import json
from pathlib import Path

import pytest

from app.core.errors import AppError
from app.schemas.ruleset import DraftStep, RuleSetConfig, default_ruleset_config
from app.services import draft_engine

CHARS_PATH = Path(__file__).resolve().parents[2] / "web" / "src" / "data" / "characters.json"
WEPS_PATH = Path(__file__).resolve().parents[2] / "web" / "src" / "data" / "weapons.json"


def _load_sample_catalog() -> tuple[list[dict], dict[str, str]]:
    chars = [
        c
        for c in json.loads(CHARS_PATH.read_text(encoding="utf-8"))
        if c["slug"] not in ("traveler-boy", "traveler-girl")
    ]
    weps = json.loads(WEPS_PATH.read_text(encoding="utf-8"))
    weapon4_by_type: dict[str, str] = {}
    for w in weps:
        if w["rarity"] == 4 and w["weaponType"] not in weapon4_by_type:
            weapon4_by_type[w["weaponType"]] = w["slug"]
    return chars, weapon4_by_type


def _build_ruleset(*, enable_signora: bool = False, enable_supachai: bool = False) -> RuleSetConfig:
    cfg = default_ruleset_config()
    cfg.enable_signora = enable_signora
    cfg.enable_supachai = enable_supachai
    cfg.draft_steps = [
        DraftStep(step=1, side="blue", action="ban"),
        DraftStep(step=2, side="red", action="ban"),
        DraftStep(step=3, side="blue", action="pick"),
        DraftStep(step=4, side="red", action="pick"),
    ]
    return cfg


def _start_bo3_match(cfg: RuleSetConfig, chars: list[dict], *, fmt: str = "bo3"):
    inv = {c["slug"]: {"constellation": 1, "level": 90} for c in chars[:24]}
    state = draft_engine.create_initial_match_state(
        code="TEST99",
        ruleset_id="rs-1",
        ruleset_name="Test Rules",
        ruleset=cfg,
        host_user_id="u-blue",
        match_format=fmt,  # type: ignore[arg-type]
    )
    state = draft_engine.select_side(
        state,
        user_id="u-blue",
        uid="800000001",
        display_name="Blue",
        owned_characters=inv,
        side="blue",
    )
    state = draft_engine.select_side(
        state,
        user_id="u-red",
        uid="800000002",
        display_name="Red",
        owned_characters=inv,
        side="red",
    )
    state = draft_engine.set_ready(state, user_id="u-blue", ready=True)
    state = draft_engine.set_ready(state, user_id="u-red", ready=True)
    assert state.status == "drafting"
    return state


def test_signora_deducts_3_cost_and_is_once_per_match_across_bo3():
    chars, weapon4_by_type = _load_sample_catalog()
    cfg = _build_ruleset(enable_signora=True)
    state = _start_bo3_match(cfg, chars, fmt="bo3")

    five_stars = [c for c in chars[:24] if c["rarity"] == 5]
    assert len(five_stars) >= 4

    # Ban 2, pick 2 (Blue gets 5* C1 => 2.0 cost)
    state = draft_engine.apply_draft_action(state, user_id="u-blue", character_slug=five_stars[0]["slug"])
    state = draft_engine.apply_draft_action(state, user_id="u-red", character_slug=five_stars[1]["slug"])
    state = draft_engine.apply_draft_action(state, user_id="u-blue", character_slug=five_stars[2]["slug"])
    state = draft_engine.apply_draft_action(state, user_id="u-red", character_slug=five_stars[3]["slug"])
    assert state.status == "weapon_phase"

    # Blue dùng Signora -> giảm 3 cost (từ 2.0 xuống 0.0, không âm)
    state = draft_engine.use_signora(state, user_id="u-blue")
    assert state.sides["blue"].signora_used_this_game is True
    assert state.sides["blue"].total_cost == 0.0
    assert "u-blue" in state.signora_used_user_ids

    # Không thể dùng lại Signora lần 2
    with pytest.raises(AppError) as exc:
        draft_engine.use_signora(state, user_id="u-blue")
    assert exc.value.code == "SIGNORA_ALREADY_USED"

    # Kết thúc ván 1 sang ván 2
    for side_key, uid in (("blue", "u-blue"), ("red", "u-red")):
        for p in state.sides[side_key].picks:
            c = next(ch for ch in chars if ch["slug"] == p.character_slug)
            state = draft_engine.set_pick_weapon(
                state, user_id=uid, slot=p.slot, weapon_slug=weapon4_by_type[c["weapon"]], refinement=1
            )
    state = draft_engine.lock_weapons(state, user_id="u-blue")
    state = draft_engine.lock_weapons(state, user_id="u-red")
    state = draft_engine.submit_chamber_times(
        state, user_id="u-blue", chambers=[{"minutes": 8, "seconds": 0}] * 3
    )
    state = draft_engine.submit_chamber_times(
        state, user_id="u-red", chambers=[{"minutes": 7, "seconds": 0}] * 3
    )
    assert state.status == "between_games"

    state = draft_engine.choose_next_side(state, user_id="u-red", side="red")
    state = draft_engine.set_ready(state, user_id="u-blue", ready=True)
    state = draft_engine.set_ready(state, user_id="u-red", ready=True)
    assert state.current_game == 2

    # Ván 2 Blue không được dùng lại Signora, nhưng Red vẫn dùng được 1 lần
    with pytest.raises(AppError) as exc2:
        draft_engine.use_signora(state, user_id="u-blue")
    assert exc2.value.code == "SIGNORA_ALREADY_USED"

    state = draft_engine.use_signora(state, user_id="u-red")
    assert state.sides["red"].signora_used_this_game is True


def test_supachai_allows_repick_banned_or_prior_char_once_and_undo_restores():
    chars, weapon4_by_type = _load_sample_catalog()
    cfg = _build_ruleset(enable_supachai=True)
    state = _start_bo3_match(cfg, chars, fmt="bo3")

    c0, c1, c2, c3, c4, c5 = [c["slug"] for c in chars[:6]]
    # Ván 1: Blue ban c0, Red ban c1, Blue pick c2, Red pick c3
    state = draft_engine.apply_draft_action(state, user_id="u-blue", character_slug=c0)
    state = draft_engine.apply_draft_action(state, user_id="u-red", character_slug=c1)
    state = draft_engine.apply_draft_action(state, user_id="u-blue", character_slug=c2)
    state = draft_engine.apply_draft_action(state, user_id="u-red", character_slug=c3)

    # Dùng Supachai để chọn nhân vật bị Ban (c0) khi đến lượt pick: thử kiểm tra bằng undo
    # Hoàn tất ván 1 trước
    state = draft_engine.lock_weapons(state, user_id="u-blue")
    state = draft_engine.lock_weapons(state, user_id="u-red")
    state = draft_engine.submit_chamber_times(
        state, user_id="u-blue", chambers=[{"minutes": 8, "seconds": 0}] * 3
    )
    state = draft_engine.submit_chamber_times(
        state, user_id="u-red", chambers=[{"minutes": 7, "seconds": 0}] * 3
    )
    state = draft_engine.choose_next_side(state, user_id="u-red", side="red")
    state = draft_engine.set_ready(state, user_id="u-blue", ready=True)
    state = draft_engine.set_ready(state, user_id="u-red", ready=True)
    assert state.current_game == 2

    # Ván 2: Blue ban c4, Red ban c5 -> tới lượt Blue pick
    state = draft_engine.apply_draft_action(state, user_id="u-blue", character_slug=c4)
    state = draft_engine.apply_draft_action(state, user_id="u-red", character_slug=c5)

    # Bình thường không pick được c2 (đã pick ở Ván 1) hoặc c4 (bị Ban)
    with pytest.raises(AppError) as exc_prev:
        draft_engine.apply_draft_action(state, user_id="u-blue", character_slug=c2, use_supachai=False)
    assert exc_prev.value.code == "PREVIOUSLY_PICKED"

    # Bật Supachai -> pick được c2 (đã pick ván 1)
    state = draft_engine.apply_draft_action(state, user_id="u-blue", character_slug=c2, use_supachai=True)
    assert state.sides["blue"].supachai_used_this_game is True
    assert state.sides["blue"].supachai_character_slug == c2
    assert "u-blue" in state.supachai_used_user_ids

    # Nếu undo bước đó -> Supachai được hoàn trả
    state = draft_engine.undo_draft_step(state, user_id="u-red")
    assert state.sides["blue"].supachai_used_this_game is False
    assert state.sides["blue"].supachai_character_slug is None
    assert "u-blue" not in state.supachai_used_user_ids

    # Dùng lại Supachai để chọn c4 (đang bị Ban)
    state = draft_engine.apply_draft_action(state, user_id="u-blue", character_slug=c4, use_supachai=True)
    assert state.sides["blue"].picks[0].character_slug == c4
    assert "u-blue" in state.supachai_used_user_ids


def test_weapon_unlock_request_and_realtime_chamber_draft():
    chars, _ = _load_sample_catalog()
    cfg = _build_ruleset()
    state = _start_bo3_match(cfg, chars, fmt="bo1")

    c0, c1, c2, c3 = [c["slug"] for c in chars[:4]]
    state = draft_engine.apply_draft_action(state, user_id="u-blue", character_slug=c0)
    state = draft_engine.apply_draft_action(state, user_id="u-red", character_slug=c1)
    state = draft_engine.apply_draft_action(state, user_id="u-blue", character_slug=c2)
    state = draft_engine.apply_draft_action(state, user_id="u-red", character_slug=c3)
    assert state.status == "weapon_phase"

    # Blue khóa vũ khí trước, rồi xin đổi lại trong weapon_phase
    state = draft_engine.lock_weapons(state, user_id="u-blue")
    state = draft_engine.request_weapon_unlock(state, user_id="u-blue")
    assert state.weapon_unlock_request is not None
    assert state.weapon_unlock_request.requester_side == "blue"

    # Red đồng ý mở khóa -> Blue mở khóa lại
    state = draft_engine.respond_weapon_unlock(state, user_id="u-red", accept=True)
    assert state.weapon_unlock_request is None
    assert state.sides["blue"].weapons_locked is False

    # Cả 2 khóa -> vào scoring -> cập nhật nháp realtime không làm score_submitted = True
    state = draft_engine.lock_weapons(state, user_id="u-blue")
    state = draft_engine.lock_weapons(state, user_id="u-red")
    assert state.status == "scoring"

    state = draft_engine.update_chamber_draft(
        state,
        user_id="u-blue",
        chambers=[
            {"minutes": "10", "seconds": "45"},
            {"minutes": "8", "seconds": "0"},
            {"minutes": "7", "seconds": "30"},
        ],
    )
    assert state.sides["blue"].score_submitted is False
    assert state.sides["blue"].draft_chambers is not None
    assert state.sides["blue"].draft_chambers[0].minutes == "10"
    assert state.sides["blue"].draft_chambers[0].seconds == "45"

    # Trong scoring (trước khi nộp điểm), Blue vẫn có thể xin mở khóa để quay lại weapon_phase
    state = draft_engine.request_weapon_unlock(state, user_id="u-blue")
    state = draft_engine.respond_weapon_unlock(state, user_id="u-red", accept=True)
    assert state.status == "weapon_phase"
    assert state.sides["blue"].weapons_locked is False
    assert state.sides["blue"].draft_chambers is None
