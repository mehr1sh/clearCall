"""Yama question schema for ClearCall.

Questions are written in English (as the model card recommends); the transcript text stays in its
original language and script.

The payment and link wordings were narrowed on the validation split (legitimate calls that only
mention paying a bill or a bank website scored high with broader wordings). See TEST_RESULTS.md. Each question is a `noul` (yes/no) decision; Yama answers all of
them for a text in one call. Scores are P(yes) from the model's calibrated head. They are signals
for the rule engine, not probabilities that a call is fraudulent.
"""
from __future__ import annotations

SIGNALS: dict[str, str] = {
    "impersonation": "Is the speaker claiming to represent a bank, the police, a government authority, a payment service or another trusted organisation?",
    "threat": "Is the speaker threatening arrest, legal action, account blocking, financial loss or another bad consequence?",
    "urgency": "Is the speaker pressuring the listener to act immediately or discouraging them from taking time to verify?",
    "isolation": "Is the speaker asking the listener not to tell family, friends, bank staff or the authorities, or to stay on the call?",
    "credential": "Is the speaker asking the listener to share an OTP, UPI PIN, password, CVV, card number or other secret code?",
    "payment": "Is the speaker asking the listener to send money, pay a fee or approve a payment to the speaker or to an account the speaker gives?",
    "remoteAccess": "Is the speaker asking the listener to install a remote-access or screen-sharing app or give control of their device?",
    "link": "Is the speaker asking the listener to click or open a link that the speaker has sent them?",
    "verification": "Is the speaker encouraging the listener to verify independently through an official number, branch or app?",
    "refusal": "Is the speaker refusing, questioning or rejecting a request to share information or send money?",
}


def questions(keys: list[str] | None = None) -> dict:
    keys = keys or list(SIGNALS)
    return {k: {"type": "noul", "instructions": SIGNALS[k]} for k in keys if k in SIGNALS}
