"""Check real-time Messenger through the gateway on an isolated test stack."""

import argparse
from contextlib import ExitStack
from uuid import uuid4

from websockets.exceptions import InvalidStatus
from websockets.sync.client import connect

from messenger_flow import account, call, command_result


def subscribe(stack, messenger, actor):
    _, result = call("POST", messenger + "/events/ticket", headers=actor)
    protocols = ["messenger.v1", "ticket." + result["ticket"]]
    url = messenger.replace("http", "ws", 1) + "/events"
    socket = stack.enter_context(connect(url, subprotocols=protocols, close_timeout=1))
    assert socket.recv(timeout=3) == "changed"
    try:
        with connect(url, subprotocols=protocols):
            raise AssertionError("Reused WebSocket ticket")
    except InvalidStatus as error:
        assert error.response.status_code == 401
    return socket


def check(gateway):
    api = gateway.rstrip("/") + "/api/v1"
    messenger = api + "/messenger"
    call("POST", messenger + "/events/ticket", expected=401)
    with ExitStack() as stack:
        _, author = stack.enter_context(account(api))
        recipient_id, recipient = stack.enter_context(account(api))
        _, outsider = stack.enter_context(account(api))
        devices = [subscribe(stack, messenger, actor) for actor in (author, recipient, recipient)]
        private = subscribe(stack, messenger, outsider)
        _, created = call("POST", messenger + "/conversations", headers={**author, "Idempotency-Key": str(uuid4())},
                          body={"memberIds": [recipient_id]}, expected=202)
        for socket in devices:
            assert socket.recv(timeout=3) == "changed"
        chat = command_result(messenger, created["commandId"], author)["resourceId"]
        history = f"{messenger}/conversations/{chat}/messages"
        send = history + "/" + str(uuid4())
        body = {"text": "Сообщение · Message"}
        call("PUT", send, headers=author, body=body, expected=202)
        for socket in devices:
            assert socket.recv(timeout=3) == "changed"
        assert call("GET", history, headers=recipient)[1]["items"][0]["text"] == body["text"]
        call("PUT", send, headers=author, body=body, expected=202)
        for socket in (private, devices[1]):
            try:
                socket.recv(timeout=0.5)
            except TimeoutError:
                continue
            raise AssertionError("Unexpected notification for outsider or duplicate")
    print("WebSocket delivery passed for sender, two recipient devices, ticket replay and member isolation.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("gateway")
    check(parser.parse_args().gateway)
