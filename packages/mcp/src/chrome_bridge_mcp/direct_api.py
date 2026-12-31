from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from pydantic import ValidationError

from .bridge import BrowserController


class DirectMethodNotFoundError(ValueError):
    pass


class DirectArgumentError(ValueError):
    pass


class DirectDispatcher:
    """Invoke the transport-neutral controller with MCP-compatible arguments."""

    def __init__(self, controller: BrowserController, tool_manager: Any) -> None:
        self._controller = controller
        self._tools = {tool.name: tool for tool in tool_manager.list_tools()}

    def definitions(self) -> list[dict[str, Any]]:
        return [
            {
                "name": tool.name,
                "description": tool.description,
                "inputSchema": tool.parameters,
            }
            for tool in self._tools.values()
        ]

    def parse(self, method: str, arguments: Mapping[str, Any]) -> dict[str, Any]:
        """Check the arguments of a call and fill in their defaults."""
        tool = self._tools.get(method)
        if tool is None:
            raise DirectMethodNotFoundError(f"Unknown browser method: {method}")
        try:
            parsed = tool.fn_metadata.arg_model.model_validate(dict(arguments))
        except ValidationError as error:
            raise DirectArgumentError(str(error)) from error
        return parsed.model_dump()

    async def call(self, method: str, values: dict[str, Any]) -> Any:
        """Run a call with the arguments that parse returned."""
        controller = self._controller
        browser_id = values.get("browser_id")
        tab_id = values.get("tab_id")
        video = values.get("video_filename")
        if method == "browser_instances":
            return controller.instances()
        if method == "browser_tabs":
            return await controller.list_tabs(browser_id)
        if method == "browser_tab_open":
            return await controller.open_tab(
                values["url"], values["active"], browser_id, values["set_target"]
            )
        if method == "browser_tab_close":
            return await controller.close_tab(tab_id, browser_id)
        if method == "browser_tab_select":
            return await controller.select_tab(tab_id, browser_id)
        if method == "browser_tab_activate":
            return await controller.activate_tab(
                tab_id, browser_id, values["set_target"]
            )
        if method == "browser_snapshot":
            return await controller.snapshot(browser_id, tab_id=tab_id)
        if method == "browser_dialog_respond":
            return await controller.respond_to_dialog(
                values["dialog_ref"],
                values["action"],
                values["prompt_text"],
                browser_id,
                tab_id=tab_id,
            )
        if method == "browser_click":
            return await controller.click(
                values["element"],
                values["ref"],
                browser_id,
                video,
                tab_id=tab_id,
            )
        if method == "browser_hover":
            return await controller.hover(
                values["element"],
                values["ref"],
                browser_id,
                video,
                tab_id=tab_id,
            )
        if method == "browser_drag":
            return await controller.drag(
                values["startElement"],
                values["startRef"],
                values["endElement"],
                values["endRef"],
                browser_id,
                video,
                tab_id=tab_id,
            )
        if method == "browser_upload_file":
            return await controller.upload_files(
                values["element"],
                values["ref"],
                values["paths"],
                browser_id,
                video,
                tab_id=tab_id,
            )
        if method == "browser_type":
            return await controller.type_text(
                values["element"],
                values["ref"],
                values["text"],
                values["submit"],
                browser_id,
                video,
                tab_id=tab_id,
            )
        if method == "browser_select_option":
            return await controller.select_option(
                values["element"],
                values["ref"],
                values["values"],
                browser_id,
                video,
                tab_id=tab_id,
            )
        if method == "browser_press_key":
            return await controller.press_key_result(
                values["key"], browser_id, video, tab_id=tab_id
            )
        if method == "browser_navigate":
            return await controller.navigate(
                values["url"], browser_id, video, tab_id=tab_id
            )
        if method == "browser_go_back":
            return await controller.go_back(browser_id, video, tab_id=tab_id)
        if method == "browser_go_forward":
            return await controller.go_forward(browser_id, video, tab_id=tab_id)
        if method == "browser_wait":
            return await controller.wait_result(
                values["time"], browser_id, video, tab_id=tab_id
            )
        if method == "browser_wait_for":
            return await controller.wait_for(
                values["text"],
                values["state"],
                values["timeout"],
                browser_id,
                video,
                tab_id=tab_id,
            )
        if method == "browser_download_file":
            return await controller.download_file(
                values["element"],
                values["ref"],
                values["timeout"],
                browser_id,
                tab_id=tab_id,
            )
        if method == "browser_record_video":
            return await controller.record_video(
                values["filename"],
                values["duration"],
                browser_id,
                tab_id=tab_id,
            )
        if method == "browser_screenshot":
            return await controller.screenshot_result(browser_id, tab_id=tab_id)
        if method == "browser_get_console_logs":
            return await controller.console_logs(browser_id, tab_id=tab_id)
        raise DirectMethodNotFoundError(f"Unknown browser method: {method}")


SHARED = "shared"


def operation_lane(
    controller: BrowserController, method: str, values: Mapping[str, Any]
) -> str | tuple[str, int] | None:
    """Which operations a call has to wait for.

    SHARED: the operations on the shared target, and an exclusive session.
    (browser, tab): the other calls in that tab. None: no other call.
    """
    if method in {"browser_instances", "browser_tabs"}:
        return None
    if method == "browser_tab_select" or values.get("set_target") is True:
        return SHARED
    if method == "browser_tab_open":
        return None
    tab_id = values.get("tab_id")
    if tab_id is None:
        return SHARED
    browser_id = values.get("browser_id")
    if not controller.supports_named_tabs(browser_id):
        # An older extension refuses a named tab at once, but closes one directly.
        return SHARED if method == "browser_tab_close" else None
    if method == "browser_tab_close":
        # A client that never names tabs keeps its order: its close waits for the
        # operations it sent before, which are in the shared lane.
        if not controller.is_named_tab(browser_id, tab_id):
            return SHARED
    else:
        controller.note_named_tab(browser_id, tab_id)
    return controller.resolve_browser_id(browser_id), tab_id
