from __future__ import annotations

from pydantic import ValidationError
import pytest

from app.data_loader import get_weapons
from app.schemas.ruleset import CharacterCustomCost, CostMilestone, CostRules, WeaponCustomCost
from app.services.cost_engine import (
    calc_chamber_scores,
    calc_character_cost,
    calc_cost_penalty_seconds,
    calc_weapon_cost,
    calc_weapon_refinement_seconds,
    find_signature_weapon_custom_cost,
)


def test_default_character_and_weapon_costs() -> None:
    rules = CostRules()

    # 5★ mặc định C0 = 1, mỗi +1 cung mệnh thêm 1 cost
    assert calc_character_cost("jean", 0, rules) == 1.0
    assert calc_character_cost("jean", 1, rules) == 2.0
    assert calc_character_cost("jean", 6, rules) == 7.0

    # 4★ mặc định 0 cost, nhưng có thể tùy chỉnh số lẻ (vd 0.5)
    assert calc_character_cost("bennett", 6, rules) == 0.0
    rules_with_override = CostRules(
        character_overrides={"bennett": [0.0, 0.0, 0.0, 0.0, 0.0, 0.5, 1.0]}
    )
    assert calc_character_cost("bennett", 5, rules_with_override) == 0.5
    assert calc_character_cost("bennett", 6, rules_with_override) == 1.0

    # Vũ khí 5★ mặc định 1 cost (không đổi theo tinh luyện); 4★ = 0 cost
    assert calc_weapon_cost("amos-bow", rules) == 1.0
    assert calc_weapon_cost("favonius-warbow", rules) == 0.0

    # Tinh luyện vũ khí 5★ mặc định R1..R5 = 0, +5, +10, +15, +20 giây; 4★ = 0s
    assert [calc_weapon_refinement_seconds("amos-bow", r, rules) for r in range(1, 6)] == [
        0.0,
        5.0,
        10.0,
        15.0,
        20.0,
    ]
    assert [calc_weapon_refinement_seconds("favonius-warbow", r, rules) for r in range(1, 6)] == [
        0.0,
        0.0,
        0.0,
        0.0,
        0.0,
    ]

    # Tùy chỉnh riêng Cost cơ bản và thời gian tinh luyện từng vũ khí
    weapon_rules = CostRules(
        weapon_cost_overrides={"favonius-warbow": 0.5, "amos-bow": 2.0},
        weapon_refinement_overrides={"amos-bow": [0.0, 10.0, 20.0, 30.0, 40.0]},
    )
    assert calc_weapon_cost("favonius-warbow", weapon_rules) == 0.5
    assert calc_weapon_cost("amos-bow", weapon_rules) == 2.0
    assert calc_weapon_refinement_seconds("amos-bow", 3, weapon_rules) == 20.0


def test_legacy_cost_rules_migration_and_catalog() -> None:
    legacy = CostRules.model_validate(
        {
            "defaultWeapon5Costs": [2.0, 2.5, 3.0, 3.5, 4.0],
            "defaultWeapon4Costs": [0.5, 1.0, 1.5, 2.0, 2.5],
            "defaultWeapon3Costs": [0.0, 0.0, 0.0, 0.0, 0.0],
            "weaponOverrides": {"amos-bow": [1.5, 2.0, 2.5, 3.0, 3.5]},
        }
    )
    assert legacy.default_weapon_5_cost == 2.0
    assert legacy.default_weapon_4_cost == 0.5
    assert legacy.weapon_cost_overrides == {"amos-bow": 1.5}
    assert legacy.default_weapon_5_refinement_seconds == [0.0, 5.0, 10.0, 15.0, 20.0]

    weapons = get_weapons()
    assert len(weapons) > 0
    assert all(w["rarity"] in (4, 5) for w in weapons)
    assert all(int(w["id"]) < 300000 for w in weapons)
    slugs = {w["slug"] for w in weapons}
    assert "serpent-devourer-sublimation" not in slugs
    assert "cool-steel" not in slugs


def test_milestone_penalty_seconds() -> None:
    # Nhân toàn bộ Tổng Cost theo hệ số của mốc hiện tại [min_cost, max_cost) + bonus của mốc đó
    rules = CostRules(
        base_seconds_per_cost=5.0,
        milestones=[
            CostMilestone(min_cost=0.0, max_cost=6.0, seconds_per_cost=5.0, bonus_seconds=0.0),
            CostMilestone(min_cost=6.0, max_cost=12.0, seconds_per_cost=8.0, bonus_seconds=10.0),
            CostMilestone(min_cost=12.0, max_cost=None, seconds_per_cost=12.0, bonus_seconds=20.0),
        ],
    )
    assert calc_cost_penalty_seconds(0.0, rules) == 0.0
    assert calc_cost_penalty_seconds(4.5, rules) == 22.5
    # Chạm đúng mốc 6.0 -> áp dụng mốc 6..12: 6.0 * 8 + 10 = 58.0
    assert calc_cost_penalty_seconds(6.0, rules) == 58.0
    # 7.5 cost -> thuộc mốc 6..12: 7.5 * 8 + 10 = 70.0 (không cộng dồn bonus mốc trước)
    assert calc_cost_penalty_seconds(7.5, rules) == 70.0
    # Chạm đúng mốc 12.0 -> áp dụng mốc 12..∞: 12.0 * 12 + 20 = 164.0
    assert calc_cost_penalty_seconds(12.0, rules) == 164.0
    # 13.0 cost -> 13.0 * 12 + 20 = 176.0
    assert calc_cost_penalty_seconds(13.0, rules) == 176.0

    # Không có mốc -> dùng base_seconds_per_cost
    no_milestone_rules = CostRules(base_seconds_per_cost=5.0, milestones=[])
    assert calc_cost_penalty_seconds(6.0, no_milestone_rules) == 30.0

    # Khoảng hở dưới min_cost đầu tiên và vượt max_cost hữu hạn cuối cùng
    bounded_rules = CostRules(
        base_seconds_per_cost=4.0,
        milestones=[
            CostMilestone(min_cost=6.0, max_cost=12.0, seconds_per_cost=8.0, bonus_seconds=10.0),
        ],
    )
    assert calc_cost_penalty_seconds(4.0, bounded_rules) == 16.0
    # Chạm đúng max_cost hữu hạn khi không có mốc kế tiếp vẫn ăn mốc đó: 12.0 * 8 + 10 = 106.0
    assert calc_cost_penalty_seconds(12.0, bounded_rules) == 106.0
    # Vượt quá max_cost hữu hạn cuối -> fallback về base_seconds_per_cost: 14.0 * 4 = 56.0
    assert calc_cost_penalty_seconds(14.0, bounded_rules) == 56.0


def test_chamber_10_minute_subtraction_math() -> None:
    from app.schemas.ruleset import RuleSetConfig

    diffs, total = calc_chamber_scores(
        [
            {"minutes": 8, "seconds": 30},  # 10:00 - 8:30 = 90s
            {"minutes": 7, "seconds": 45},  # 10:00 - 7:45 = 135s
            {"minutes": 10, "seconds": 0},  # 10:00 - 10:00 = 0s
        ]
    )
    assert diffs == [90, 135, 0]
    assert total == 225

    with pytest.raises(ValueError):
        calc_chamber_scores(
            [
                {"minutes": 10, "seconds": 1},
                {"minutes": 8, "seconds": 0},
                {"minutes": 8, "seconds": 0},
            ]
        )

    assert RuleSetConfig.model_validate({"chamberBaseSeconds": 540}).chamber_base_seconds == 600


def test_custom_cost_rules_and_calculations() -> None:
    # Ghi chú điều kiện bắt buộc không được trống
    with pytest.raises(ValidationError):
        CharacterCustomCost(id="cc-1", costs=[0, 1, 2, 3, 4, 5, 6], note="   ")
    with pytest.raises(ValidationError):
        WeaponCustomCost(id="wc-1", cost=1.5, refinement_seconds=[0, 0, 0, 0, 0], note="")

    # Không cho phép trùng ID Custom Cost trên cùng nhân vật / vũ khí
    with pytest.raises(ValidationError):
        CostRules(
            character_custom_costs={
                "furina": [
                    CharacterCustomCost(id="cc-1", costs=[2, 3, 4, 5, 6, 7, 8], note="Đi cùng Neuvillette"),
                    CharacterCustomCost(id="cc-1", costs=[1, 2, 3, 4, 5, 6, 7], note="Trùng ID"),
                ]
            }
        )

    rules = CostRules(
        character_custom_costs={
            "bennett": [
                CharacterCustomCost(
                    id="cc-1",
                    costs=[0.5, 0.5, 0.5, 0.5, 0.5, 1.0, 1.5],
                    note="Đi cùng đội hình Mavuika Melt",
                ),
            ]
        },
        weapon_custom_costs={
            "favonius-warbow": [
                WeaponCustomCost(
                    id="wc-1",
                    cost=0.5,
                    refinement_seconds=[0.0, 2.0, 4.0, 6.0, 8.0],
                    note="Trang bị cho Yelan / Furina",
                )
            ]
        },
    )

    assert calc_character_cost("bennett", 6, rules) == 0.0
    assert calc_character_cost("bennett", 6, rules, "cc-1") == 1.5
    assert calc_character_cost("bennett", 6, rules, "unknown-id") == 0.0

    assert calc_weapon_cost("favonius-warbow", rules) == 0.0
    assert calc_weapon_cost("favonius-warbow", rules, "wc-1") == 0.5
    assert calc_weapon_cost("favonius-warbow", rules, "unknown-id") == 0.0

    assert calc_weapon_refinement_seconds("favonius-warbow", 5, rules) == 0.0
    assert calc_weapon_refinement_seconds("favonius-warbow", 5, rules, "wc-1") == 8.0
    assert calc_weapon_refinement_seconds("favonius-warbow", 5, rules, "unknown-id") == 0.0


def test_signature_weapon_custom_cost_validation_and_calculation() -> None:
    # Luật Trấn: tự sinh ghi chú nếu để trống, đọc mảng 7 mức C0–C6
    sig = WeaponCustomCost(
        id="wc-sig",
        mode="signature",
        refinement_seconds=[0.0, 5.0, 10.0, 15.0, 20.0],
        note="",
        character_slug="arlecchino",
        constellation_costs=[0.5, 1.0, 1.0, 1.5, 1.5, 2.0, 2.5],
    )
    assert sig.note == "Trấn Arlecchino"
    assert sig.cost == 0.5

    # Thiếu nhân vật trấn hoặc chọn slug giới tính Nhà Lữ Hành -> lỗi
    with pytest.raises(ValidationError):
        WeaponCustomCost(
            id="wc-err",
            mode="signature",
            constellation_costs=[0.5, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0],
        )
    with pytest.raises(ValidationError):
        WeaponCustomCost(
            id="wc-err-trv",
            mode="signature",
            character_slug="traveler-boy",
            constellation_costs=[0.5, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0],
        )
    # Sai loại vũ khí (Furina dùng Kiếm Đơn, không cầm Thương Crimson Moon's Semblance) -> lỗi
    with pytest.raises(ValidationError):
        CostRules(
            weapon_custom_costs={
                "crimson-moon-s-semblance": [
                    WeaponCustomCost(
                        id="wc-wrong-type",
                        mode="signature",
                        character_slug="furina",
                        constellation_costs=[0.5, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0],
                    )
                ]
            }
        )
    # Trùng nhân vật trấn trên cùng vũ khí -> lỗi
    with pytest.raises(ValidationError):
        CostRules(
            weapon_custom_costs={
                "crimson-moon-s-semblance": [
                    WeaponCustomCost(
                        id="wc-1",
                        mode="signature",
                        character_slug="arlecchino",
                        constellation_costs=[0.5, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0],
                    ),
                    WeaponCustomCost(
                        id="wc-2",
                        mode="signature",
                        character_slug="arlecchino",
                        constellation_costs=[0.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5],
                    ),
                ]
            }
        )

    # Tương thích ngược JSON cũ không có field mode/characterSlug/constellationCosts
    legacy = CostRules.model_validate(
        {
            "weaponCustomCosts": {
                "crimson-moon-s-semblance": [
                    {
                        "id": "wc-legacy",
                        "cost": 1.5,
                        "refinementSeconds": [0, 5, 10, 15, 20],
                        "note": "Điều kiện cũ",
                    }
                ]
            }
        }
    )
    assert legacy.weapon_custom_costs["crimson-moon-s-semblance"][0].mode == "other"
    assert legacy.weapon_custom_costs["crimson-moon-s-semblance"][0].character_slug is None

    # Tính Cost cuối theo cung mệnh (VD: Arlecchino + Crimson Moon's Semblance gốc 0.5)
    rules = CostRules(
        weapon_cost_overrides={"crimson-moon-s-semblance": 0.5},
        weapon_custom_costs={"crimson-moon-s-semblance": [sig]},
    )
    matched = find_signature_weapon_custom_cost("crimson-moon-s-semblance", "arlecchino", rules)
    assert matched is not None
    assert matched.id == "wc-sig"
    assert find_signature_weapon_custom_cost("crimson-moon-s-semblance", "hu-tao", rules) is None

    assert calc_weapon_cost("crimson-moon-s-semblance", rules) == 0.5
    assert calc_weapon_cost("crimson-moon-s-semblance", rules, "wc-sig", constellation=0) == 0.5
    assert calc_weapon_cost("crimson-moon-s-semblance", rules, "wc-sig", constellation=1) == 1.0
    assert calc_weapon_cost("crimson-moon-s-semblance", rules, "wc-sig", constellation=3) == 1.5
    assert calc_weapon_cost("crimson-moon-s-semblance", rules, "wc-sig", constellation=6) == 2.5
