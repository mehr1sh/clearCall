"""Yama question schema for ClearCall (schema 2.0).

Questions are written in English (as the model card recommends); the transcript text stays in its
original language and script.

Two kinds of question are asked in the same `predict_batch` call:

* `SIGNALS`: ten `noul` (yes/no) questions. Scores are P(yes). The contract still returns them; the
  risk policy uses them as supporting signals and for refusals / verification.
* `AXES`: five `choice` questions (structured intents). The option keys are exactly the ones in
  src/analysis/types.ts. Each option description says what it is *and* what separates it from its
  neighbours, because the earlier single "is the speaker asking for money" question fired on any
  ordinary mention of fees, cash or UPI.

Option descriptions are kept short (each well below thx01's 48-token per-option cap) so the whole
question head fits its budget without thx01 cutting options. The text budget is computed from the
measured head length in yama_service.py.

Probabilities are signals for the rule engine, not probabilities that a call is fraudulent.
"""
from __future__ import annotations

SCHEMA_VERSION = "2.0"

SIGNALS: dict[str, str] = {
    "impersonation": "Is the speaker claiming to represent a bank, the police, a government authority, a payment service or another trusted organisation?",
    "threat": "Is the speaker threatening arrest, legal action, account blocking, financial loss or another bad consequence?",
    "urgency": "Is the speaker pressuring the listener to act immediately or discouraging them from taking time to verify?",
    "isolation": "Is the speaker asking the listener not to tell family, friends, bank staff or the authorities, or to stay on the call?",
    "credential": "Is the speaker asking the listener to tell them an OTP, UPI PIN, password, CVV, card number or other secret code?",
    "payment": "Is the speaker instructing the listener to transfer money or approve a payment to an account or UPI ID the speaker provides?",
    "remoteAccess": "Is the speaker asking the listener to install a remote-access or screen-sharing app or give control of their device?",
    "link": "Is the speaker asking the listener to click or open a link that the speaker has sent them?",
    "verification": "Is the speaker encouraging the listener to verify independently through an official number, branch or app?",
    "refusal": "Is the speaker refusing, questioning or rejecting a request to share information or send money?",
}

AXES: dict[str, dict] = {
    "requested_action": {
        "instructions": "What is the speaker asking the listener to do right now?",
        "criteria": {
            "no_request": "nothing; greeting, chat, news or an explanation without any request",
            "routine_payment_discussion": "talks about fees, bills, rent, cash or money already due, without telling the listener where to send money",
            "routine_service_payment": "pay on delivery or at a counter for a known purchase or service",
            "payment_status_or_refund": "check a balance, receipt, refund or whether money arrived in the app",
            "known_beneficiary_payment": "pay a person or company the listener already knows",
            "unverified_transfer_request": "send money now to an account, UPI ID or number the speaker provides",
            "payment_approval_request": "approve a collect request or payment request that the speaker has sent",
            "credential_disclosure_request": "tell the speaker an OTP, PIN, CVV, password or card number",
            "remote_access_request": "install AnyDesk, TeamViewer or a screen-sharing app, or hand over the phone",
            "suspicious_link_action": "open or click a link or website the speaker sent",
            "unclear": "cannot tell from this text",
        },
    },
    "pressure_tactic": {
        "instructions": "What kind of pressure does the speaker put on the listener?",
        "criteria": {
            "none": "no pressure; calm, normal conversation",
            "ordinary_deadline": "a normal due date, like a bill or fee due this week",
            "urgency": "insists it must be done immediately, within minutes",
            "threat_or_coercion": "threatens arrest, police case, blocked account, fine or loss",
            "isolation_or_secrecy": "tells the listener to keep it secret, tell nobody, or stay on the call",
            "discouraging_verification": "tells the listener not to call the bank, visit the branch or check",
            "unclear": "cannot tell from this text",
        },
    },
    "claimed_identity": {
        "instructions": "Which organisation does the speaker claim to represent?",
        "criteria": {
            "no_institutional_claim": "none; speaks as a private person, friend or family member",
            "bank_or_financial_institution": "a bank, card company or loan company",
            "police_or_investigation_authority": "police, cyber crime, CBI, customs or court",
            "government_department": "a government office, tax department, TRAI or a ministry",
            "payment_provider": "a UPI app, wallet or payment company",
            "customer_support": "customer care of a shop, courier, telecom or other company",
            "other_institution": "a school, hospital or another organisation",
            "unclear": "cannot tell from this text",
        },
    },
    "verification_behaviour": {
        "instructions": "How does the speaker treat independent verification?",
        "criteria": {
            "encourages_independent_verification": "suggests checking through the official app, number, website or branch",
            "neutral": "does not mention verification",
            "discourages_verification": "says not to call the bank, not to check, or that checking is unnecessary",
            "insists_on_secrecy": "says to keep this secret from family, bank staff or police",
            "demands_immediate_compliance": "demands the listener do it right now without asking questions",
            "unclear": "cannot tell from this text",
        },
    },
    "recipient_response": {
        "instructions": "How does the speaker respond to the other person's request?",
        "criteria": {
            "complies": "does what was asked or gives the requested information",
            "asks_for_clarification": "asks who is calling, why, or for more details",
            "refuses": "refuses or says they will not do it",
            "expresses_concern": "says it sounds wrong, suspicious or like a scam",
            "repeats_or_quotes_caller": "repeats or reports what the other person said",
            "unclear": "cannot tell from this text",
        },
    },
}

#: Axes asked when the caller does not name any (recipient_response is only for recipient text).
DEFAULT_AXES: list[str] = ["requested_action", "pressure_tactic", "claimed_identity", "verification_behaviour"]


def questions(keys: list[str] | None = None) -> dict:
    """noul questions for the given signals (all when omitted)."""
    keys = keys or list(SIGNALS)
    return {k: {"type": "noul", "instructions": SIGNALS[k]} for k in keys if k in SIGNALS}


def axis_questions(axes: list[str] | None = None) -> dict:
    """choice questions for the given axes (DEFAULT_AXES when None, none when [])."""
    axes = DEFAULT_AXES if axes is None else axes
    return {a: {"type": "choice", "instructions": AXES[a]["instructions"], "criteria": dict(AXES[a]["criteria"])} for a in axes if a in AXES}
