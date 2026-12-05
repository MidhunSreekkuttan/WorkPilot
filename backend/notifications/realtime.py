import json
import logging

import requests
from django.conf import settings
from django.db import transaction
from rest_framework.utils.encoders import JSONEncoder

logger = logging.getLogger(__name__)


def to_json_safe(value):
    """Normalize DRF ReturnDict/UUID/datetime values into plain JSON primitives."""
    return json.loads(json.dumps(value, cls=JSONEncoder))


def is_realtime_enabled():
    return bool(getattr(settings, "REALTIME_ENABLED", True)) and bool(
        getattr(settings, "REALTIME_SERVER_URL", "")
    )


def _normalize_user_ids(user_ids):
    if not user_ids:
        return []
    seen = set()
    normalized = []
    for uid in user_ids:
        if uid is None:
            continue
        cleaned = str(uid).strip()
        if cleaned and cleaned not in seen:
            seen.add(cleaned)
            normalized.append(cleaned)
    return normalized


def _build_dispatch_body(*, event, payload, user_ids=None, room=None):
    event_name = str(event or "").strip()
    if not event_name:
        return None

    normalized_ids = _normalize_user_ids(user_ids)
    cleaned_room = str(room or "").strip()
    if not normalized_ids and not cleaned_room:
        return None

    body = {
        "event": event_name,
        "payload": to_json_safe(payload if payload is not None else {}),
    }
    if normalized_ids:
        body["userIds"] = normalized_ids
    if cleaned_room:
        body["room"] = cleaned_room
    return body


def _post_realtime_payload(body):
    if not body or not is_realtime_enabled():
        return False

    base_url = str(getattr(settings, "REALTIME_SERVER_URL", "")).rstrip("/")
    secret = str(
        getattr(settings, "REALTIME_INTERNAL_SECRET", "")
        or getattr(settings, "NODE_INTERNAL_SECRET", "")
        or getattr(settings, "SECRET_KEY", "")
        or "workpilot-dev-internal-secret"
    )
    timeout = float(getattr(settings, "REALTIME_TIMEOUT_SECONDS", 2.5))

    try:
        response = requests.post(
            f"{base_url}/internal/events/emit",
            json=body,
            headers={
                "X-Internal-Secret": secret,
                "Content-Type": "application/json",
            },
            timeout=timeout,
        )
        if response.status_code >= 400:
            logger.warning(
                "Realtime emit failed with HTTP %s: %s",
                response.status_code,
                response.text[:250],
            )
            return False
        return True
    except requests.RequestException as exc:
        logger.warning("Realtime server unreachable during emit: %s", exc)
        return False
    except Exception:
        logger.exception("Unexpected error while emitting realtime event")
        return False


def emit_realtime_event(*, event, payload=None, user_ids=None, room=None, on_commit=True):
    """Dispatch a single Socket.IO event via the Node realtime server."""
    body = _build_dispatch_body(
        event=event,
        payload=payload,
        user_ids=user_ids,
        room=room,
    )
    if body is None:
        return

    if on_commit:
        transaction.on_commit(lambda: _post_realtime_payload(body))
    else:
        _post_realtime_payload(body)


def emit_realtime_batch(dispatches, *, on_commit=True):
    """Dispatch one or more heterogeneous Socket.IO events in a single HTTP request."""
    bodies = []
    for item in dispatches or []:
        if not isinstance(item, dict):
            continue
        body = _build_dispatch_body(
            event=item.get("event"),
            payload=item.get("payload"),
            user_ids=item.get("userIds") or item.get("user_ids"),
            room=item.get("room"),
        )
        if body is not None:
            bodies.append(body)

    if not bodies:
        return

    request_body = bodies[0] if len(bodies) == 1 else {"events": bodies}

    if on_commit:
        transaction.on_commit(lambda: _post_realtime_payload(request_body))
    else:
        _post_realtime_payload(request_body)
