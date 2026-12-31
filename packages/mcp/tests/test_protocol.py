from __future__ import annotations

import pytest

from chrome_bridge_mcp.protocol import (
    PROTOCOL_SCHEMA,
    PROTOCOL_V2_SCHEMA,
    ProtocolValidationError,
    validate_extension_initial_message,
    validate_extension_runtime_message,
    validate_server_message,
)

ID = "123e4567-e89b-42d3-a456-426614174000"


def test_schema_lists_all_protocol_commands() -> None:
    command_types = PROTOCOL_SCHEMA["$defs"]["commandRequest"]["properties"]["type"][
        "enum"
    ]
    assert len(command_types) == 23
    assert len(set(command_types)) == 23
    assert "page.drag" in command_types
    assert "page.uploadFile" in command_types
    assert "page.recordVideo" in command_types
    assert "page.waitFor" in command_types
    assert "page.downloadFile" in command_types
    assert "page.dialogRespond" in command_types


def test_protocol_v2_requires_stable_browser_identity() -> None:
    assert PROTOCOL_V2_SCHEMA["$defs"]["hello"]["additionalProperties"] is False
    validate_extension_initial_message(
        {
            "type": "hello",
            "protocolVersion": 2,
            "extensionVersion": "0.1.0",
            "browserId": ID,
            "browserLabel": "Work",
        }
    )
    with pytest.raises(ProtocolValidationError):
        validate_extension_initial_message(
            {
                "type": "hello",
                "protocolVersion": 2,
                "extensionVersion": "0.1.0",
                "browserId": ID,
            }
        )
    with pytest.raises(ProtocolValidationError):
        validate_extension_initial_message(
            {
                "type": "hello",
                "protocolVersion": 2,
                "extensionVersion": "0.1.0",
                "browserId": ID,
                "browserLabel": "   ",
            }
        )


@pytest.mark.parametrize(
    "message",
    [
        {"id": ID, "type": "tabs.list", "params": {}},
        {
            "id": ID,
            "type": "page.drag",
            "params": {
                "startElement": "Card",
                "startRef": "s1e2",
                "endElement": "Done",
                "endRef": "s1e3",
            },
        },
        {
            "id": ID,
            "type": "page.uploadFile",
            "params": {
                "element": "Add photos",
                "ref": "s1e4",
                "paths": ["/tmp/one.png", "/tmp/two.png"],
            },
        },
        {
            "id": ID,
            "type": "page.recordVideo",
            "params": {"filename": "fixture.webm", "duration": 1.5},
        },
        {
            "id": ID,
            "type": "page.wait",
            "params": {"time": 1, "videoFilename": "wait.webm"},
        },
        {
            "id": ID,
            "type": "page.waitFor",
            "params": {"text": "Ready", "state": "visible", "timeout": 10},
        },
        {
            "id": ID,
            "type": "page.downloadFile",
            "params": {"element": "Export", "ref": "s1e5", "timeout": 60},
        },
        {
            "id": ID,
            "type": "page.dialogRespond",
            "params": {
                "dialogRef": "s2d1",
                "action": "accept",
                "promptText": "LLM response",
            },
        },
        {"type": "pong"},
    ],
)
def test_server_message_validation_accepts_valid_messages(message: object) -> None:
    validate_server_message(message)


@pytest.mark.parametrize(
    "message",
    [
        {"id": ID, "type": "tabs.list", "params": {"extra": True}},
        {"id": ID, "type": "tabs.close", "params": {"tabId": "1"}},
        {"id": ID, "type": "page.wait", "params": {"time": 11}},
        {
            "id": ID,
            "type": "page.waitFor",
            "params": {"text": "Ready", "state": "present", "timeout": 10},
        },
        {
            "id": ID,
            "type": "page.downloadFile",
            "params": {"element": "Export", "ref": "s1e5", "timeout": 60.1},
        },
        {
            "id": ID,
            "type": "page.dialogRespond",
            "params": {"dialogRef": "s1e2", "action": "accept"},
        },
        {
            "id": ID,
            "type": "page.recordVideo",
            "params": {"filename": "fixture.webm", "duration": 10.1},
        },
        {
            "id": ID,
            "type": "page.uploadFile",
            "params": {"element": "Add", "ref": "s1e2", "paths": []},
        },
        {"id": ID, "type": "page.unknown", "params": {}},
        {"type": "pong", "extra": True},
    ],
)
def test_server_message_validation_rejects_invalid_messages(message: object) -> None:
    with pytest.raises(ProtocolValidationError):
        validate_server_message(message)


def test_extension_lifecycle_messages_are_disjoint() -> None:
    hello = {
        "type": "hello",
        "protocolVersion": 1,
        "extensionVersion": "0.1.0",
    }
    validate_extension_initial_message(hello)
    validate_extension_runtime_message({"type": "ping"})
    with pytest.raises(ProtocolValidationError):
        validate_extension_runtime_message(hello)


@pytest.mark.parametrize(
    "message",
    [
        {"id": ID, "ok": True, "result": {}},
        {"id": ID, "ok": False, "error": "No tab"},
    ],
)
def test_extension_response_envelopes_accept_valid_messages(message: object) -> None:
    validate_extension_runtime_message(message)


@pytest.mark.parametrize(
    "message",
    [
        {"id": ID, "ok": True},
        {"id": ID, "ok": False, "error": ""},
        {"id": ID, "ok": True, "result": {}, "error": "mixed"},
        {"id": "not-a-uuid", "ok": True, "result": {}},
    ],
)
def test_extension_response_envelopes_reject_invalid_messages(message: object) -> None:
    with pytest.raises(ProtocolValidationError):
        validate_extension_runtime_message(message)


PAGE_PARAMS: dict[str, dict[str, object]] = {
    "page.snapshot": {},
    "page.screenshot": {},
    "page.getConsoleLogs": {},
    "page.goBack": {},
    "page.goForward": {},
    "page.click": {"element": "a", "ref": "s1e1"},
    "page.hover": {"element": "a", "ref": "s1e1"},
    "page.uploadFile": {"element": "a", "ref": "s1e1", "paths": ["/a"]},
    "page.drag": {
        "startElement": "a",
        "startRef": "s1e1",
        "endElement": "b",
        "endRef": "s1e2",
    },
    "page.type": {"element": "a", "ref": "s1e1", "text": "", "submit": False},
    "page.selectOption": {"element": "a", "ref": "s1e1", "values": ["x"]},
    "page.pressKey": {"key": "a"},
    "page.navigate": {"url": "https://example.test/"},
    "page.wait": {"time": 1},
    "page.waitFor": {"text": "a", "state": "visible", "timeout": 1},
    "page.downloadFile": {"element": "a", "ref": "s1e1", "timeout": 1},
    "page.recordVideo": {"filename": "a.webm", "duration": 1},
    "page.dialogRespond": {"dialogRef": "s1d1", "action": "accept"},
}


def test_every_page_command_accepts_an_optional_tab_id() -> None:
    commands = PROTOCOL_SCHEMA["$defs"]["commandRequest"]["properties"]["type"]["enum"]
    assert set(PAGE_PARAMS) == {c for c in commands if c.startswith("page.")}
    for command, params in PAGE_PARAMS.items():
        validate_server_message({"id": ID, "type": command, "params": params})
        validate_server_message(
            {"id": ID, "type": command, "params": {**params, "tabId": 7}}
        )
        for bad in ("7", -1, None):
            with pytest.raises(ProtocolValidationError):
                validate_server_message(
                    {"id": ID, "type": command, "params": {**params, "tabId": bad}}
                )


def test_only_open_and_activate_accept_set_target() -> None:
    for command, params, accepted in [
        ("tabs.open", {"url": "about:blank", "active": False}, True),
        ("tabs.activate", {"tabId": 1}, True),
        ("tabs.select", {"tabId": 1}, False),
        ("tabs.close", {"tabId": 1}, False),
    ]:
        message = {
            "id": ID,
            "type": command,
            "params": {**params, "setTarget": False},
        }
        if accepted:
            validate_server_message(message)
        else:
            with pytest.raises(ProtocolValidationError):
                validate_server_message(message)
