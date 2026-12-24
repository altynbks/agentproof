"""Optional presentation events for a streamed run."""

from contextvars import ContextVar

listener = ContextVar("desk_listener", default=None)


def emit(kind, **payload):
    receive = listener.get()
    if receive is not None:
        receive(kind, payload)
