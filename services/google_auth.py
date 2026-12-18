"""Google OpenID Connect credential verification."""

from typing import Any

from google.auth.exceptions import TransportError
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2 import id_token


class GoogleAuthError(Exception):
    """Raised when a Google credential cannot be trusted."""


class GoogleAuthUnavailable(GoogleAuthError):
    """Raised when Google's verification keys cannot be reached."""


def verify_google_credential(credential: str, audience: str) -> dict[str, Any]:
    if not audience:
        raise GoogleAuthUnavailable("Google sign-in is not configured on this server.")

    try:
        claims = id_token.verify_oauth2_token(credential, GoogleRequest(), audience)
    except ValueError as exc:
        raise GoogleAuthError("Google could not verify this sign-in. Please try again.") from exc
    except TransportError as exc:
        raise GoogleAuthUnavailable(
            "Google sign-in is temporarily unavailable. Please try again."
        ) from exc

    if claims.get("iss") not in ("accounts.google.com", "https://accounts.google.com"):
        raise GoogleAuthError("Google could not verify this sign-in. Please try again.")
    if not claims.get("sub") or claims.get("email_verified") is not True:
        raise GoogleAuthError("Use a Google account with a verified email address.")
    return claims
