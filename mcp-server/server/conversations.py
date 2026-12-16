"""
In-memory conversation store for multi-turn MCP sessions.

Key: session_id (str) → Conversation { session_id, anonymous_id, messages[], timestamps }
Eviction: lazy prune entries older than 2 hours on each access.

This store is a cache, not the authority. The backend persists the anonymous
guest session (MongoDB, 48 h TTL) under ``anonymous_id``, and ``anonymous_id``
is derived from the unguessable ``session_id`` (see ``guest_session_id_for``),
so after a restart or a prune the conversation can be read back from the
backend with nothing but the session_id the host already holds.
"""
from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets
import time
import uuid
from dataclasses import dataclass, field

MAX_AGE_SECONDS = 7200  # 2 hours
MAX_CONVERSATIONS = 1000  # memory cap
MAX_MESSAGES_PER_SESSION = 20
_KEEP_RECENT = 15  # keep last N messages verbatim when summarizing

# Exactly the shape create() mints: "mcp-" + secrets.token_urlsafe(24).
_SESSION_ID_RE = re.compile(r"^mcp-[A-Za-z0-9_-]{32}$")
_GUEST_ID_DOMAIN = b"trailverse-mcp-guest-session:v1:"


def is_restorable_session_id(session_id: str | None) -> bool:
    """True only for session ids this server mints (no backend call for anything else)."""
    return isinstance(session_id, str) and bool(_SESSION_ID_RE.match(session_id))


def guest_session_id_for(session_id: str) -> str:
    """Backend guest bearer id (guest_v2_<uuid4>) for one MCP session id.

    One-way: the guest id cannot be turned back into a session id, and it is
    keyed by the server's MCP key when one is configured, so a session id seen
    by a host does not by itself reveal the website guest id. The result is a
    valid V2 guest id, which the backend accepts as the session's identity.
    """
    digest = hmac.new(
        os.getenv("MCP_BYPASS_KEY", "").encode("utf-8"),
        _GUEST_ID_DOMAIN + session_id.encode("utf-8"),
        hashlib.sha256,
    ).digest()
    return f"guest_v2_{uuid.UUID(bytes=digest[:16], version=4)}"


def _summarize_older_messages(older: list[dict]) -> str:
    """Extract key travel context from older user messages (ignoring assistant
    messages to avoid self-reinforcing hallucination loops)."""
    user_text = " ".join(
        m["content"] for m in older if m.get("role") == "user" and m.get("content")
    )
    if not user_text:
        return ""

    parts = ["[CONVERSATION CONTEXT — extracted from earlier messages]"]

    park = re.search(
        r"(?:going to|visiting|trip to|plan for|heading to|explore)\s+"
        r"([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*(?:\s+National\s+Park)?)",
        user_text,
    )
    if park:
        parts.append(f"Park: {park.group(1)}")

    dates = re.search(
        r"(?:from|between|starting|arriving|dates?:?\s*)"
        r"(\w+ \d{1,2}(?:\s*[-–to]+\s*\w+ \d{1,2})?(?:,?\s*\d{4})?)",
        user_text,
        re.IGNORECASE,
    )
    if dates:
        parts.append(f"Dates: {dates.group(1)}")

    group = re.search(
        r"(\d+)\s*(?:people|person|adults?|of us|travelers?|in (?:our|the) group)",
        user_text,
        re.IGNORECASE,
    )
    if group:
        parts.append(f"Group size: {group.group(1)}")

    budget = re.search(
        r"(?:budget|spend|spending|afford)\s*(?:is|of|around|about)?\s*\$?"
        r"([\d,]+(?:\s*[-–to]+\s*\$?[\d,]+)?)",
        user_text,
        re.IGNORECASE,
    )
    if budget:
        parts.append(f"Budget: ${budget.group(1)}")

    interests = list(
        {
            m.lower()
            for m in re.findall(
                r"(hiking|camping|photography|wildlife|stargazing|fishing|kayaking|"
                r"rock climbing|backpacking|scenic drives?|waterfalls?|sunrise|sunset|"
                r"family.friendly|kid.friendly|accessible|easy trails?|moderate|"
                r"challenging|strenuous)",
                user_text,
                re.IGNORECASE,
            )
        }
    )
    if interests:
        parts.append(f"Interests: {', '.join(interests[:8])}")

    accom = re.search(
        r"(camping|tent|rv|car camping|backcountry|lodge|hotel|cabin|glamping|airbnb)",
        user_text,
        re.IGNORECASE,
    )
    if accom:
        parts.append(f"Accommodation: {accom.group(1)}")

    parts.append(
        f"[{len(older)} earlier messages summarized above]"
    )
    return "\n".join(parts)


@dataclass
class Conversation:
    session_id: str
    anonymous_id: str
    messages: list[dict] = field(default_factory=list)
    created_at: float = field(default_factory=time.monotonic)
    last_active: float = field(default_factory=time.monotonic)

    def append_message(self, role: str, content: str) -> None:
        self.messages.append({"role": role, "content": content})
        if len(self.messages) > MAX_MESSAGES_PER_SESSION:
            older = self.messages[:-_KEEP_RECENT]
            recent = self.messages[-_KEEP_RECENT:]
            summary = _summarize_older_messages(older)
            if summary:
                self.messages = [
                    {"role": "system", "content": summary},
                    *recent,
                ]
            else:
                self.messages = recent
        self.last_active = time.monotonic()


class ConversationStore:
    def __init__(self) -> None:
        self._store: dict[str, Conversation] = {}

    def _prune(self) -> None:
        cutoff = time.monotonic() - MAX_AGE_SECONDS
        expired = [k for k, v in self._store.items() if v.last_active < cutoff]
        for k in expired:
            del self._store[k]

    def get(self, session_id: str) -> Conversation | None:
        self._prune()
        conv = self._store.get(session_id)
        if conv:
            conv.last_active = time.monotonic()
        return conv

    def _insert(self, conv: Conversation) -> Conversation:
        self._prune()
        if len(self._store) >= MAX_CONVERSATIONS and conv.session_id not in self._store:
            oldest = min(self._store, key=lambda k: self._store[k].last_active)
            del self._store[oldest]
        self._store[conv.session_id] = conv
        return conv

    def create(self) -> Conversation:
        sid = f"mcp-{secrets.token_urlsafe(24)}"
        return self._insert(Conversation(session_id=sid, anonymous_id=guest_session_id_for(sid)))

    def restore(self, session_id: str, messages: list[dict]) -> Conversation | None:
        """Re-cache a conversation the backend still holds (after a restart or prune).

        Returns None, caching nothing, when there is no completed message to restore.
        """
        history = [
            {"role": m["role"], "content": m["content"]}
            for m in messages
            if isinstance(m, dict)
            and m.get("role") in ("user", "assistant")
            and isinstance(m.get("content"), str)
            and m["content"]
        ][-_KEEP_RECENT:]
        if not history:
            return None
        return self._insert(Conversation(
            session_id=session_id,
            anonymous_id=guest_session_id_for(session_id),
            messages=history,
        ))


conversation_store = ConversationStore()  # module-level singleton
