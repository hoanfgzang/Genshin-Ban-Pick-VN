from __future__ import annotations

from fastapi.testclient import TestClient

from app.core.errors import AppError
from app.data_loader import get_character_map
from app.schemas.ruleset import (
    CostMilestone,
    CostRules,
    RuleSetConfig,
    WeaponCustomCost,
    default_3v3_draft_steps,
    default_ruleset_config,
)
from app.services import draft_engine


def _register_user(client: TestClient, uid: str, name: str) -> tuple[str, str]:
    res = client.post(
        "/api/auth/register",
        json={"uid": uid, "displayName": name, "password": "Password123"},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    return body["user"]["id"], body["token"]


def _non_traveler_slugs(count: int) -> list[str]:
    slugs = [
        slug
        for slug in get_character_map()
        if not slug.startswith("traveler-")
    ]
    assert len(slugs) >= count
    return slugs[:count]


def test_default_3v3_draft_steps_snake_order() -> None:
    steps = default_3v3_draft_steps()
    assert len(steps) == 50
    assert (steps[0].side, steps[0].action) == ("blue", "ban")
    assert (steps[1].side, steps[1].action) == ("red", "ban")
    assert (steps[2].side, steps[2].action) == ("blue", "pick")
    assert (steps[3].side, steps[3].action) == ("red", "pick")
    assert (steps[4].side, steps[4].action) == ("red", "pick")
    assert (steps[-1].side, steps[-1].action) == ("blue", "pick")

    blue_picks = sum(1 for s in steps if s.side == "blue" and s.action == "pick")
    red_picks = sum(1 for s in steps if s.side == "red" and s.action == "pick")
    assert blue_picks == 24
    assert red_picks == 24


def test_3v3_snapshot_defaults_and_full_flow_engine() -> None:
    base_cfg = default_ruleset_config()
    base_cfg.cost_rules.milestones = [
        CostMilestone(min_cost=0.0, max_cost=6.0, seconds_per_cost=5.0),
        CostMilestone(min_cost=6.0, max_cost=None, seconds_per_cost=12.0),
    ]
    base_cfg.cost_rules.character_overrides["arlecchino"] = [2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0]
    base_cfg.cost_rules.weapon_custom_costs["crimson-moon-s-semblance"] = [
        WeaponCustomCost(
            id="sig-arle",
            mode="signature",
            character_slug="arlecchino",
            constellation_costs=[0.5, 1.0, 2.0, 3.0, 4.0, 5.0, 6.0],
            refinement_seconds=[0.0, 5.0, 10.0, 15.0, 20.0],
            note="Trấn Arlecchino",
        )
    ]
    base_cfg.enable_supachai = True
    base_cfg.weapon_phase_seconds = 90

    state = draft_engine.create_initial_match_state(
        code="T3V301",
        ruleset_id="rs-1",
        ruleset_name="Standard",
        ruleset=base_cfg,
        host_user_id="b0",
        match_format="3v3",
    )
    assert state.format == "3v3"
    assert len(state.ruleset.draft_steps) == 50
    assert state.ruleset.cost_rules.milestones == []
    assert state.ruleset.cost_rules.base_seconds_per_cost == 5.0
    assert state.ruleset.enable_supachai is False
    assert state.ruleset.ban_seconds == 120
    assert state.ruleset.pick_seconds == 150
    assert state.ruleset.use_reserve_time is True
    assert state.ruleset.reserve_time_seconds == 400
    assert state.ruleset.max_overtime_seconds == 900
    assert state.ruleset.weapon_phase_seconds == 900
    # Giữ nguyên bảng giá override & signature custom cost
    assert state.ruleset.cost_rules.character_overrides["arlecchino"][0] == 2.0
    assert "crimson-moon-s-semblance" in state.ruleset.cost_rules.weapon_custom_costs

    # Seat 6 players: b0/b1/b2 and r0/r1/r2
    inventories = {
        "b0": {"arlecchino": {"constellation": 2, "level": 100}},
        "b1": {"arlecchino": {"constellation": 0, "level": 90}},
        "b2": {},  # does not own arlecchino
        "r0": {"traveler-girl": {"constellation": 6, "level": 90}},
        "r1": {},
        "r2": {},
    }
    for side, prefix in (("blue", "b"), ("red", "r")):
        for idx in range(3):
            uid = f"{prefix}{idx}"
            state = draft_engine.select_side(
                state,
                user_id=uid,
                uid=f"80000000{prefix}{idx}",
                display_name=uid.upper(),
                owned_characters=inventories[uid],
                side=side,  # type: ignore[arg-type]
                member_index=idx,
            )

    # Seat taken error
    try:
        draft_engine.select_side(
            state,
            user_id="intruder",
            uid="899999999",
            display_name="Intruder",
            owned_characters={},
            side="blue",
            member_index=0,
        )
        raise AssertionError("Expected SEAT_TAKEN")
    except AppError as err:
        assert err.code == "SEAT_TAKEN"
        assert err.error_key == "error.match.seatTaken"

    # Ready 5 players -> still lobby; 6th -> drafting
    for uid in ("b0", "b1", "b2", "r0", "r1"):
        state = draft_engine.set_ready(state, user_id=uid, ready=True)
        assert state.status == "lobby"
    state = draft_engine.set_ready(state, user_id="r2", ready=True)
    assert state.status == "drafting"

    # Non-captain cannot draft
    try:
        draft_engine.apply_draft_action(state, user_id="b1", character_slug=None)
        raise AssertionError("Expected captain check")
    except AppError as err:
        assert err.error_key == "error.match.onlyCaptainDraft"

    # Complete 2 bans + 48 picks (with arlecchino first for blue, Traveler pyro for red & dendro for blue)
    pool = [s for s in _non_traveler_slugs(55) if s != "arlecchino"]
    ban_blue, ban_red = pool[0], pool[1]
    pick_pool = pool[2:]

    state = draft_engine.apply_draft_action(state, user_id="b0", character_slug=ban_blue)
    state = draft_engine.apply_draft_action(state, user_id="r0", character_slug=ban_red)

    blue_pick_num = 0
    red_pick_num = 0
    pool_idx = 0
    while state.status == "drafting":
        step = draft_engine.get_current_step(state)
        assert step is not None
        actor = "b0" if step.side == "blue" else "r0"
        if step.side == "blue" and blue_pick_num == 0:
            slug = "arlecchino"
            blue_pick_num += 1
        elif step.side == "red" and red_pick_num == 0:
            slug = "traveler-pyro"
            red_pick_num += 1
        elif step.side == "blue" and blue_pick_num == 1:
            # Blue cannot pick traveler-pyro (male/female unified)
            try:
                draft_engine.apply_draft_action(state, user_id="b0", character_slug="traveler-pyro")
                raise AssertionError("Expected duplicate traveler element rejection")
            except AppError as err:
                assert err.code == "ALREADY_PICKED"
            # Blue CAN pick traveler-dendro
            slug = "traveler-dendro"
            blue_pick_num += 1
        else:
            slug = pick_pool[pool_idx]
            pool_idx += 1
            if step.side == "blue":
                blue_pick_num += 1
            else:
                red_pick_num += 1
        state = draft_engine.apply_draft_action(state, user_id=actor, character_slug=slug)

    assert state.status == "weapon_phase"
    assert len(state.sides["blue"].picks) == 24
    assert len(state.sides["red"].picks) == 24

    # Slot 0 (arlecchino) assigned to member 0 (b0: C2 Lv100 -> cost 4.0)
    arle_pick = state.sides["blue"].picks[0]
    assert arle_pick.assigned_member_index == 0
    assert arle_pick.is_owned_by_member is True
    assert arle_pick.constellation == 2
    assert arle_pick.level == 100
    assert arle_pick.character_cost == 4.0

    # Equip signature weapon on arlecchino (C2 -> signature cost 2.0)
    state = draft_engine.set_pick_weapon(
        state,
        user_id="b0",
        slot=0,
        weapon_slug="crimson-moon-s-semblance",
        refinement=1,
    )
    assert state.sides["blue"].picks[0].weapon_cost == 2.0

    # Member b1 cannot edit slot 0 (belongs to room 1 / b0)
    try:
        draft_engine.set_pick_weapon(
            state,
            user_id="b1",
            slot=0,
            weapon_slug=None,
            refinement=1,
        )
        raise AssertionError("Expected room ownership check")
    except AppError as err:
        assert err.error_key == "error.match.onlyOwnRoomWeapon"

    # Drag arlecchino from pos 0 (Room 1 / b0 C2) to pos 8 (Room 2 / b1 C0)
    order = list(range(24))
    order[0], order[8] = order[8], order[0]
    state = draft_engine.reorder_lineup(state, user_id="b0", side="blue", order=order)
    moved = state.sides["blue"].picks[0]
    assert moved.assigned_member_index == 1
    assert moved.is_owned_by_member is True
    assert moved.constellation == 0
    assert moved.level == 90
    assert moved.character_cost == 2.0
    # Signature weapon cost also recalculated for C0!
    assert moved.weapon_cost == 0.5

    # Drag arlecchino to pos 16 (Room 3 / b2 does NOT own it)
    order2 = list(order)
    order2[8], order2[16] = order2[16], order2[8]
    state = draft_engine.reorder_lineup(state, user_id="b0", side="blue", order=order2)
    unowned = state.sides["blue"].picks[0]
    assert unowned.assigned_member_index == 2
    assert unowned.is_owned_by_member is False
    assert unowned.constellation == 0
    assert unowned.character_cost == 2.0

    # Refresh b2 inventory mid-weapon-phase to add arlecchino C6!
    state = draft_engine.refresh_side_inventory(
        state,
        user_id="b2",
        owned_characters={"arlecchino": {"constellation": 6, "level": 100}},
    )
    synced = state.sides["blue"].picks[0]
    assert synced.is_owned_by_member is True
    assert synced.constellation == 6
    assert synced.character_cost == 8.0
    assert synced.weapon_cost == 6.0

    # Flat cost = total_cost * 5.0 (no milestones!)
    assert state.sides["blue"].cost_penalty_seconds == round(state.sides["blue"].total_cost * 5.0, 2)

    # Non-captain cannot lock weapons
    try:
        draft_engine.lock_weapons(state, user_id="b1")
        raise AssertionError("Expected captain lock check")
    except AppError as err:
        assert err.error_key == "error.match.onlyCaptainAction"

    state = draft_engine.lock_weapons(state, user_id="b0")
    state = draft_engine.lock_weapons(state, user_id="r0")
    assert state.status == "scoring"

    # Concurrent chamber draft edits by b1 (index 1) and b2 (index 2) merge safely
    state = draft_engine.update_chamber_draft(
        state,
        user_id="b1",
        chambers=[
            {"minutes": "1", "seconds": "0"},
            {"minutes": "7", "seconds": "30"},
            {"minutes": "1", "seconds": "0"},
        ],
    )
    state = draft_engine.update_chamber_draft(
        state,
        user_id="b2",
        chambers=[
            {"minutes": "2", "seconds": "0"},
            {"minutes": "2", "seconds": "0"},
            {"minutes": "8", "seconds": "15"},
        ],
    )
    assert state.sides["blue"].draft_chambers is not None
    assert (state.sides["blue"].draft_chambers[1].minutes, state.sides["blue"].draft_chambers[1].seconds) == ("7", "30")
    assert (state.sides["blue"].draft_chambers[2].minutes, state.sides["blue"].draft_chambers[2].seconds) == ("8", "15")

    # Non-captain cannot finalize scores
    try:
        draft_engine.submit_chamber_times(
            state,
            user_id="b1",
            chambers=[{"minutes": 8, "seconds": 0}] * 3,
        )
        raise AssertionError("Expected captain submit check")
    except AppError as err:
        assert err.error_key == "error.match.onlyCaptainSubmitScores"

    state = draft_engine.submit_chamber_times(
        state,
        user_id="b0",
        chambers=[
            {"minutes": 9, "seconds": 0},
            {"minutes": 9, "seconds": 0},
            {"minutes": 9, "seconds": 0},
        ],
    )
    state = draft_engine.submit_chamber_times(
        state,
        user_id="r0",
        chambers=[
            {"minutes": 5, "seconds": 0},
            {"minutes": 5, "seconds": 0},
            {"minutes": 5, "seconds": 0},
        ],
    )
    assert state.status == "finished"
    assert state.winner_side in ("blue", "red", "draw")


def test_3v3_invites_up_to_six_and_participant_history(test_client: TestClient) -> None:
    users = [_register_user(test_client, f"81000000{i}", f"P{i}") for i in range(7)]
    host_id, host_tok = users[0]

    rs_id = test_client.get("/api/rulesets").json()[0]["id"]
    created = test_client.post(
        "/api/matches",
        headers={"Authorization": f"Bearer {host_tok}"},
        json={"rulesetId": rs_id, "format": "3v3"},
    )
    assert created.status_code == 200, created.text
    code = created.json()["code"]
    assert created.json()["format"] == "3v3"
    assert len(created.json()["ruleset"]["draftSteps"]) == 50

    # Seat first 6 players via WS
    for i in range(6):
        side = "blue" if i < 3 else "red"
        member_idx = i % 3
        tok = users[i][1]
        with test_client.websocket_connect(f"/ws/matches/{code}?token={tok}") as ws:
            _ = ws.receive_json()
            ws.send_json({"action": "select_side", "side": side, "memberIndex": member_idx})
            joined = ws.receive_json()
            assert joined["type"] == "match:state"

    # Inviting 7th player now returns MATCH_FULL
    inv = test_client.post(
        f"/api/matches/{code}/invites",
        headers={"Authorization": f"Bearer {host_tok}"},
        json={"targetUid": "810000006"},
    )
    assert inv.status_code == 400
    assert inv.json()["code"] == "MATCH_FULL"

    # Non-captain player #2 (index 1) sees the match in /api/me/matches
    my_matches = test_client.get(
        "/api/me/matches",
        headers={"Authorization": f"Bearer {users[1][1]}"},
    )
    assert my_matches.status_code == 200
    found = next(m for m in my_matches.json() if m["code"] == code)
    assert found["format"] == "3v3"
    assert len(found["bluePlayers"]) == 3
    assert len(found["redPlayers"]) == 3
    assert host_id == found["bluePlayer"]["userId"]


def test_3v3_swap_rooms_moves_player_and_characters() -> None:
    state = draft_engine.create_initial_match_state(
        code="T3SWAP",
        ruleset_id="rs-1",
        ruleset_name="Standard",
        ruleset=default_ruleset_config(),
        host_user_id="b0",
        match_format="3v3",
    )
    for side, prefix in (("blue", "b"), ("red", "r")):
        for idx in range(3):
            uid = f"{prefix}{idx}"
            state = draft_engine.select_side(
                state,
                user_id=uid,
                uid=f"82000000{prefix}{idx}",
                display_name=uid.upper(),
                owned_characters={},
                side=side,  # type: ignore[arg-type]
                member_index=idx,
            )
    for uid in ("b0", "b1", "b2", "r0", "r1", "r2"):
        state = draft_engine.set_ready(state, user_id=uid, ready=True)

    slugs = _non_traveler_slugs(50)
    idx = 0
    while state.status == "drafting":
        step = draft_engine.get_current_step(state)
        assert step is not None
        actor = "b0" if step.side == "blue" else "r0"
        state = draft_engine.apply_draft_action(state, user_id=actor, character_slug=slugs[idx])
        idx += 1

    assert state.status == "weapon_phase"
    orig_lineup = list(state.sides["blue"].lineup)
    room0_orig = orig_lineup[0:8]
    room1_orig = orig_lineup[8:16]
    room2_orig = orig_lineup[16:24]

    # Non-captain cannot swap rooms
    try:
        draft_engine.swap_3v3_rooms(state, user_id="b1", side="blue", from_room=1, to_room=2)
        raise AssertionError("Expected 403 for non-captain")
    except AppError as err:
        assert err.status_code == 403
        assert err.error_key == "error.match.onlyCaptainAction"

    # Captain swaps Room 2 (b1) <-> Room 3 (b2)
    state = draft_engine.swap_3v3_rooms(state, user_id="b0", side="blue", from_room=1, to_room=2)
    blue = state.sides["blue"]
    assert [m.player.user_id for m in blue.members if m.player] == ["b0", "b2", "b1"]
    assert [m.slot_index for m in blue.members] == [0, 1, 2]
    assert blue.lineup[0:8] == room0_orig
    assert blue.lineup[8:16] == room2_orig
    assert blue.lineup[16:24] == room1_orig
    assert all(blue.picks[p].assigned_member_index == 1 for p in room2_orig)
    assert all(blue.picks[p].assigned_member_index == 2 for p in room1_orig)
    assert blue.player is not None and blue.player.user_id == "b0"

    # Captain swaps themselves: Room 1 (b0) <-> Room 2 (b2)
    state = draft_engine.swap_3v3_rooms(state, user_id="b0", side="blue", from_room=0, to_room=1)
    blue = state.sides["blue"]
    assert [m.player.user_id for m in blue.members if m.player] == ["b2", "b0", "b1"]
    assert [m.slot_index for m in blue.members] == [0, 1, 2]
    assert blue.lineup[0:8] == room2_orig
    assert blue.lineup[8:16] == room0_orig
    assert blue.lineup[16:24] == room1_orig
    # Captain identity preserved
    assert blue.player is not None and blue.player.user_id == "b0"

    # b2 (now at index 0) is still NOT Captain
    try:
        draft_engine.swap_3v3_rooms(state, user_id="b2", side="blue", from_room=0, to_room=1)
        raise AssertionError("Expected 403 for non-captain seated at room 1")
    except AppError as err:
        assert err.status_code == 403
        assert err.error_key == "error.match.onlyCaptainAction"

    # Original captain b0 (now at index 1) can still reorder rooms and lock weapons
    state = draft_engine.swap_3v3_rooms(state, user_id="b0", side="blue", from_room=1, to_room=0)
    assert [m.player.user_id for m in state.sides["blue"].members if m.player] == ["b0", "b2", "b1"]
    state = draft_engine.lock_weapons(state, user_id="b0")
    state = draft_engine.lock_weapons(state, user_id="r0")
    assert state.status == "scoring"

    # Draft chambers swap along with rooms
    state = draft_engine.update_chamber_draft(
        state,
        user_id="b2",
        chambers=[
            {"minutes": "1", "seconds": "0"},
            {"minutes": "7", "seconds": "20"},
            {"minutes": "1", "seconds": "0"},
        ],
    )
    state = draft_engine.update_chamber_draft(
        state,
        user_id="b1",
        chambers=[
            {"minutes": "1", "seconds": "0"},
            {"minutes": "1", "seconds": "0"},
            {"minutes": "8", "seconds": "45"},
        ],
    )
    state = draft_engine.swap_3v3_rooms(state, user_id="b0", side="blue", from_room=1, to_room=2)
    draft = state.sides["blue"].draft_chambers
    assert draft is not None
    assert (draft[1].minutes, draft[1].seconds) == ("8", "45")
    assert (draft[2].minutes, draft[2].seconds) == ("7", "20")


def _recv_until(ws, target_type: str):
    for _ in range(120):
        msg = ws.receive_json()
        if msg.get("type") == target_type:
            return msg
        if msg.get("type") == "match:error" and target_type != "match:error":
            raise AssertionError(f"Unexpected match:error while waiting for {target_type}: {msg}")
    raise AssertionError(f"Did not receive {target_type}")


def test_3v3_private_team_chat_isolation_and_cleanup_on_finish(test_client: TestClient) -> None:
    from app.services.room_manager import room_manager

    users = [_register_user(test_client, f"83000000{i}", f"C{i}") for i in range(7)]
    host_tok = users[0][1]

    rs_id = test_client.get("/api/rulesets").json()[0]["id"]
    created = test_client.post(
        "/api/matches",
        headers={"Authorization": f"Bearer {host_tok}"},
        json={"rulesetId": rs_id, "format": "3v3"},
    )
    assert created.status_code == 200, created.text
    code = created.json()["code"]

    with (
        test_client.websocket_connect(f"/ws/matches/{code}?token={users[0][1]}") as ws_b0,
        test_client.websocket_connect(f"/ws/matches/{code}?token={users[1][1]}") as ws_b1,
        test_client.websocket_connect(f"/ws/matches/{code}?token={users[2][1]}") as ws_b2,
        test_client.websocket_connect(f"/ws/matches/{code}?token={users[3][1]}") as ws_r0,
        test_client.websocket_connect(f"/ws/matches/{code}?token={users[4][1]}") as ws_r1,
        test_client.websocket_connect(f"/ws/matches/{code}?token={users[5][1]}") as ws_r2,
        test_client.websocket_connect(f"/ws/matches/{code}?token={users[6][1]}") as ws_spec,
    ):
        all_ws = [ws_b0, ws_b1, ws_b2, ws_r0, ws_r1, ws_r2, ws_spec]
        for ws in all_ws:
            init = ws.receive_json()
            assert init["type"] == "match:state"

        # Seat 6 players
        for idx, ws in enumerate((ws_b0, ws_b1, ws_b2, ws_r0, ws_r1, ws_r2)):
            side = "blue" if idx < 3 else "red"
            ws.send_json({"action": "select_side", "side": side, "memberIndex": idx % 3})
            _ = _recv_until(ws, "team_chat:history")

        # Drain pending state broadcasts before chat test
        for ws in all_ws:
            ws.send_json({"action": "ping"})
            _ = _recv_until(ws, "pong")

        # Blue P1 sends a private message -> Blue P1/P2/P3 receive it; Red/Spectator do NOT
        ws_b0.send_json({"action": "send_team_chat", "content": "Pick Furina trước nhé"})
        for blue_ws in (ws_b0, ws_b1, ws_b2):
            chat_evt = _recv_until(blue_ws, "team_chat:message")
            assert chat_evt["message"]["side"] == "blue"
            assert chat_evt["message"]["content"] == "Pick Furina trước nhé"
            assert chat_evt["message"]["senderMemberIndex"] == 0

        for other_ws in (ws_r0, ws_spec):
            other_ws.send_json({"action": "ping"})
            nxt = other_ws.receive_json()
            assert nxt["type"] == "pong", f"Leaked event to non-teammate: {nxt}"

        # Reconnect Blue P2 -> gets Blue chat history; Red P1 gets empty history
        with test_client.websocket_connect(f"/ws/matches/{code}?token={users[1][1]}") as ws_b1_re:
            _ = _recv_until(ws_b1_re, "match:state")
            hist = _recv_until(ws_b1_re, "team_chat:history")
            assert hist["side"] == "blue"
            assert len(hist["messages"]) == 1
            assert hist["messages"][0]["content"] == "Pick Furina trước nhé"

        with test_client.websocket_connect(f"/ws/matches/{code}?token={users[3][1]}") as ws_r0_re:
            _ = _recv_until(ws_r0_re, "match:state")
            hist_r = _recv_until(ws_r0_re, "team_chat:history")
            assert hist_r["side"] == "red"
            assert hist_r["messages"] == []

        # Rate limit: 4 more allowed (total 5 within 4s window), 6th rejected
        for i in range(4):
            ws_b0.send_json({"action": "send_team_chat", "content": f"msg {i}"})
            _ = _recv_until(ws_b0, "team_chat:message")
        ws_b0.send_json({"action": "send_team_chat", "content": "spam 6"})
        err_evt = _recv_until(ws_b0, "match:error")
        assert err_evt["code"] == "TEAM_CHAT_RATE_LIMITED"

        # Finish the match: ready -> draft 50 steps -> lock weapons -> submit scores
        for ws in (ws_b0, ws_b1, ws_b2, ws_r0, ws_r1, ws_r2):
            ws.send_json({"action": "set_ready", "ready": True})
        st_msg = _recv_until(ws_b0, "match:state")
        while st_msg["state"]["status"] != "drafting":
            st_msg = _recv_until(ws_b0, "match:state")

        slugs = _non_traveler_slugs(50)
        for step_idx, slug in enumerate(slugs):
            step = st_msg["state"]["ruleset"]["draftSteps"][step_idx]
            actor_ws = ws_b0 if step["side"] == "blue" else ws_r0
            actor_ws.send_json({"action": "draft_pick_or_ban", "characterSlug": slug})
            st_msg = _recv_until(ws_b0, "match:state")
            while st_msg["state"]["currentStepIndex"] == step_idx and st_msg["state"]["status"] == "drafting":
                st_msg = _recv_until(ws_b0, "match:state")

        assert st_msg["state"]["status"] == "weapon_phase"
        ws_b0.send_json({"action": "lock_weapons"})
        ws_r0.send_json({"action": "lock_weapons"})
        while st_msg["state"]["status"] != "scoring":
            st_msg = _recv_until(ws_b0, "match:state")

        ws_b0.send_json({"action": "submit_scores", "chambers": [{"minutes": 8, "seconds": 0}] * 3})
        ws_r0.send_json({"action": "submit_scores", "chambers": [{"minutes": 7, "seconds": 0}] * 3})

        _ = _recv_until(ws_b0, "team_chat:cleared")
        _ = _recv_until(ws_b1, "team_chat:cleared")
        assert (code.upper(), "blue") not in room_manager._team_chats
        assert (code.upper(), "red") not in room_manager._team_chats

        # Further chat attempts rejected after match finished
        ws_b0.send_json({"action": "send_team_chat", "content": "after end"})
        err_done = _recv_until(ws_b0, "match:error")
        assert err_done["code"] == "TEAM_CHAT_FINISHED"


def test_3v3_custom_timers_and_legacy_compatibility() -> None:
    legacy_payload = default_ruleset_config().model_dump(by_alias=True)
    legacy_payload.pop("team3v3Timers", None)
    parsed = RuleSetConfig.model_validate(legacy_payload)
    assert parsed.team_3v3_timers.ban_seconds == 120
    assert parsed.team_3v3_timers.pick_seconds == 150
    assert parsed.team_3v3_timers.use_reserve_time is True
    assert parsed.team_3v3_timers.reserve_time_seconds == 400
    assert parsed.team_3v3_timers.max_overtime_seconds == 900
    assert parsed.team_3v3_timers.weapon_phase_seconds == 900

    # Customizing 3v3 timers does NOT alter 1v1 timers
    parsed.ban_seconds = 30
    parsed.pick_seconds = 45
    parsed.team_3v3_timers.ban_seconds = 100
    parsed.team_3v3_timers.pick_seconds = 180
    parsed.team_3v3_timers.reserve_time_seconds = 500
    parsed.team_3v3_timers.weapon_phase_seconds = 1200
    assert parsed.ban_seconds == 30
    assert parsed.pick_seconds == 45

    st_3v3 = draft_engine.create_initial_match_state(
        code="T3CUST",
        ruleset_id="rs-1",
        ruleset_name="Custom",
        ruleset=parsed,
        host_user_id="b0",
        match_format="3v3",
    )
    assert st_3v3.ruleset.ban_seconds == 100
    assert st_3v3.ruleset.pick_seconds == 180
    assert st_3v3.ruleset.reserve_time_seconds == 500
    assert st_3v3.ruleset.weapon_phase_seconds == 1200

    st_1v1 = draft_engine.create_initial_match_state(
        code="T1CUST",
        ruleset_id="rs-1",
        ruleset_name="Custom",
        ruleset=parsed,
        host_user_id="b0",
        match_format="bo1",
    )
    assert st_1v1.ruleset.ban_seconds == 30
    assert st_1v1.ruleset.pick_seconds == 45


def test_3v3_non_captain_disconnect_pauses_and_active_match_redirect(
    test_client: TestClient,
) -> None:
    users = [_register_user(test_client, f"84000000{i}", f"R{i}") for i in range(7)]
    host_tok = users[0][1]
    p2_tok = users[1][1]
    spec_tok = users[6][1]
    rs_id = test_client.get("/api/rulesets").json()[0]["id"]

    created = test_client.post(
        "/api/matches",
        headers={"Authorization": f"Bearer {host_tok}"},
        json={"rulesetId": rs_id, "format": "3v3"},
    )
    assert created.status_code == 200, created.text
    code = created.json()["code"]

    # While in lobby -> no active match redirect
    assert (
        test_client.get("/api/me/active-match", headers={"Authorization": f"Bearer {p2_tok}"}).json()
        is None
    )

    ws_b0 = test_client.websocket_connect(f"/ws/matches/{code}?token={host_tok}").__enter__()
    ws_b1 = test_client.websocket_connect(f"/ws/matches/{code}?token={p2_tok}").__enter__()
    ws_b2 = test_client.websocket_connect(f"/ws/matches/{code}?token={users[2][1]}").__enter__()
    ws_r0 = test_client.websocket_connect(f"/ws/matches/{code}?token={users[3][1]}").__enter__()
    ws_r1 = test_client.websocket_connect(f"/ws/matches/{code}?token={users[4][1]}").__enter__()
    ws_r2 = test_client.websocket_connect(f"/ws/matches/{code}?token={users[5][1]}").__enter__()
    sockets = [ws_b0, ws_b1, ws_b2, ws_r0, ws_r1, ws_r2]

    try:
        for ws in sockets:
            _ = ws.receive_json()
        for idx, ws in enumerate(sockets):
            side = "blue" if idx < 3 else "red"
            ws.send_json({"action": "select_side", "side": side, "memberIndex": idx % 3})
            _ = _recv_until(ws, "team_chat:history")
        for ws in sockets:
            ws.send_json({"action": "set_ready", "ready": True})

        st_msg = _recv_until(ws_b0, "match:state")
        while st_msg["state"]["status"] != "drafting":
            st_msg = _recv_until(ws_b0, "match:state")

        # Verify 3v3 timers started cleanly (reserve 400s)
        assert st_msg["state"]["sides"]["blue"]["reserveRemainingSeconds"] == 400.0
        assert st_msg["state"]["ruleset"]["banSeconds"] == 120
        assert st_msg["state"]["ruleset"]["pickSeconds"] == 150
        assert st_msg["state"]["ruleset"]["weaponPhaseSeconds"] == 900

        # Active match returns isConnected=True while P2 is connected
        act_on = test_client.get(
            "/api/me/active-match", headers={"Authorization": f"Bearer {p2_tok}"}
        ).json()
        assert act_on is not None
        assert act_on["code"] == code
        assert act_on["isConnected"] is True
        assert act_on["paused"] is False

        # Spectator has no active match
        assert (
            test_client.get(
                "/api/me/active-match", headers={"Authorization": f"Bearer {spec_tok}"}
            ).json()
            is None
        )

        # Non-captain P2 disconnects during drafting -> match PAUSES (not cancelled)
        ws_b1.__exit__(None, None, None)
        paused_msg = _recv_until(ws_b0, "match:state")
        while not paused_msg["state"]["paused"]:
            paused_msg = _recv_until(ws_b0, "match:state")

        disc_players = paused_msg["state"]["pausedDisconnectedPlayers"]
        assert len(disc_players) == 1
        assert disc_players[0]["userId"] == users[1][0]
        assert disc_players[0]["side"] == "blue"
        assert disc_players[0]["memberIndex"] == 1
        assert paused_msg["state"]["pausedRemainingSeconds"] is not None

        # GET /api/matches/{code} MUST return 200 (regression test for paused 404 bug)
        rest_paused = test_client.get(f"/api/matches/{code}")
        assert rest_paused.status_code == 200
        assert rest_paused.json()["paused"] is True

        # Action during pause is rejected with MATCH_PAUSED
        ws_b0.send_json({"action": "draft_pick_or_ban", "characterSlug": _non_traveler_slugs(1)[0]})
        err = _recv_until(ws_b0, "match:error")
        assert err["code"] == "MATCH_PAUSED"

        # Active match for disconnected P2 reports isConnected=False & paused=True
        act_off = test_client.get(
            "/api/me/active-match", headers={"Authorization": f"Bearer {p2_tok}"}
        ).json()
        assert act_off is not None
        assert act_off["code"] == code
        assert act_off["isConnected"] is False
        assert act_off["paused"] is True

        # Notification WS hello also carries activeMatch
        with test_client.websocket_connect(f"/ws/notifications?token={p2_tok}") as ws_n:
            hello = ws_n.receive_json()
            assert hello["type"] == "notification:hello"
            assert hello["activeMatch"]["code"] == code
            assert hello["activeMatch"]["isConnected"] is False

        # Reconnect P2 -> match automatically resumes
        ws_b1 = test_client.websocket_connect(f"/ws/matches/{code}?token={p2_tok}").__enter__()
        resumed = _recv_until(ws_b1, "match:state")
        assert resumed["state"]["paused"] is False
        assert resumed["state"]["pausedDisconnectedPlayers"] == []
        assert resumed["state"]["turnDeadlineAt"] is not None

        # Advance to weapon_phase
        slugs = _non_traveler_slugs(50)
        cur = resumed
        for step_idx, slug in enumerate(slugs):
            step = cur["state"]["ruleset"]["draftSteps"][step_idx]
            actor_ws = ws_b0 if step["side"] == "blue" else ws_r0
            actor_ws.send_json({"action": "draft_pick_or_ban", "characterSlug": slug})
            cur = _recv_until(ws_b0, "match:state")
            while cur["state"]["currentStepIndex"] == step_idx and cur["state"]["status"] == "drafting":
                cur = _recv_until(ws_b0, "match:state")

        assert cur["state"]["status"] == "weapon_phase"

        # Non-captain P3 disconnects during weapon_phase -> PAUSES & blocks lock_weapons
        ws_b2.__exit__(None, None, None)
        wp_paused = _recv_until(ws_b0, "match:state")
        while not wp_paused["state"]["paused"]:
            wp_paused = _recv_until(ws_b0, "match:state")
        assert wp_paused["state"]["pausedDisconnectedPlayers"][0]["memberIndex"] == 2

        ws_b0.send_json({"action": "lock_weapons"})
        err_wp = _recv_until(ws_b0, "match:error")
        assert err_wp["code"] == "MATCH_PAUSED"

        # Reconnect P3 -> resumes weapon_phase
        ws_b2 = test_client.websocket_connect(f"/ws/matches/{code}?token={users[2][1]}").__enter__()
        wp_resumed = _recv_until(ws_b2, "match:state")
        assert wp_resumed["state"]["paused"] is False
        assert wp_resumed["state"]["status"] == "weapon_phase"
        assert wp_resumed["state"]["turnDeadlineAt"] is not None
    finally:
        for ws in (ws_b0, ws_b1, ws_b2, ws_r0, ws_r1, ws_r2):
            try:
                ws.__exit__(None, None, None)
            except Exception:
                pass


def test_1v1_disconnect_pause_weapon_phase_and_active_match(test_client: TestClient) -> None:
    u1_id, u1_tok = _register_user(test_client, "850000001", "OneBlue")
    u2_id, u2_tok = _register_user(test_client, "850000002", "OneRed")
    slugs = _non_traveler_slugs(24)

    # Seed inventories for 1v1
    inv_payload = {
        "version": 1,
        "characters": {
            s: {"slug": s, "constellation": 0, "level": 90} for s in slugs
        },
        "updatedAt": "2026-12-29T00:00:00Z",
    }
    assert test_client.put(
        "/api/me/inventory", headers={"Authorization": f"Bearer {u1_tok}"}, json=inv_payload
    ).status_code == 200
    assert test_client.put(
        "/api/me/inventory", headers={"Authorization": f"Bearer {u2_tok}"}, json=inv_payload
    ).status_code == 200

    rs_id = test_client.get("/api/rulesets").json()[0]["id"]
    created = test_client.post(
        "/api/matches",
        headers={"Authorization": f"Bearer {u1_tok}"},
        json={"rulesetId": rs_id, "format": "bo1"},
    )
    assert created.status_code == 200
    code = created.json()["code"]

    ws1 = test_client.websocket_connect(f"/ws/matches/{code}?token={u1_tok}").__enter__()
    ws2 = test_client.websocket_connect(f"/ws/matches/{code}?token={u2_tok}").__enter__()
    try:
        _ = ws1.receive_json()
        _ = ws2.receive_json()
        ws1.send_json({"action": "select_side", "side": "blue"})
        _ = _recv_until(ws1, "match:state")
        ws2.send_json({"action": "select_side", "side": "red"})
        _ = _recv_until(ws2, "match:state")
        ws1.send_json({"action": "set_ready", "ready": True})
        ws2.send_json({"action": "set_ready", "ready": True})

        cur = _recv_until(ws1, "match:state")
        while cur["state"]["status"] != "drafting":
            cur = _recv_until(ws1, "match:state")

        # Complete 1v1 draft into weapon_phase
        used: set[str] = set()
        steps = cur["state"]["ruleset"]["draftSteps"]
        for step_idx, step in enumerate(steps):
            chosen = next(s for s in slugs if s not in used)
            used.add(chosen)
            actor = ws1 if step["side"] == "blue" else ws2
            actor.send_json({"action": "draft_pick_or_ban", "characterSlug": chosen})
            cur = _recv_until(ws1, "match:state")
            while cur["state"]["currentStepIndex"] == step_idx and cur["state"]["status"] == "drafting":
                cur = _recv_until(ws1, "match:state")

        assert cur["state"]["status"] == "weapon_phase"
        ws2.__exit__(None, None, None)

        paused = _recv_until(ws1, "match:state")
        while not paused["state"]["paused"]:
            paused = _recv_until(ws1, "match:state")
        assert paused["state"]["pausedDisconnectedPlayers"][0]["userId"] == u2_id

        # 1v1 active match redirect payload for disconnected red player
        act = test_client.get(
            "/api/me/active-match", headers={"Authorization": f"Bearer {u2_tok}"}
        ).json()
        assert act is not None
        assert act["code"] == code
        assert act["isConnected"] is False
        assert act["paused"] is True

        ws2 = test_client.websocket_connect(f"/ws/matches/{code}?token={u2_tok}").__enter__()
        resumed = _recv_until(ws2, "match:state")
        assert resumed["state"]["paused"] is False
        assert resumed["state"]["status"] == "weapon_phase"
        assert u1_id == resumed["state"]["sides"]["blue"]["player"]["userId"]
    finally:
        for ws in (ws1, ws2):
            try:
                ws.__exit__(None, None, None)
            except Exception:
                pass


