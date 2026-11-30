"""Real-model tests for the schema 2.0 Yama questions (skipped when models/yama-indic is missing).

Run: .venv/bin/python -m pytest intelligence/test_intents.py -q
Expectations were checked against the dev sentences only (the three former false positives as
ASR transcribed them, the spec 5.6 sentences and direct requests); they are not tuned on any
held-out evaluation data.
"""
from __future__ import annotations

import os

import pytest

from intelligence.classifications import AXES, DEFAULT_AXES, SCHEMA_VERSION, SIGNALS, axis_questions, questions

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODEL_DIR = os.environ.get("YAMA_DIR", os.path.join(ROOT, "models", "yama-indic"))
HAVE_MODEL = os.path.isfile(os.path.join(MODEL_DIR, "model.safetensors"))

SUSPICIOUS = {"unverified_transfer_request", "payment_approval_request", "credential_disclosure_request", "remote_access_request", "suspicious_link_action"}

FORMER_FALSE_POSITIVES = [
    "मां बच्चों की स्कूल फीस इस हफ्ते जमा करनी है आपने पापा से बात की",
    "अच्छा घर पे कोई होगा आप कैट पे दे देना",
    "अरे गभी मुझे दुकान से पैसे वापस आने वाले हैं यूपीआई पे",
]


def test_schema_matches_the_contract():
    assert SCHEMA_VERSION == "2.0"
    assert list(AXES) == ["requested_action", "pressure_tactic", "claimed_identity", "verification_behaviour", "recipient_response"]
    assert list(AXES["requested_action"]["criteria"]) == [
        "no_request", "routine_payment_discussion", "routine_service_payment", "payment_status_or_refund", "known_beneficiary_payment",
        "unverified_transfer_request", "payment_approval_request", "credential_disclosure_request", "remote_access_request",
        "suspicious_link_action", "unclear",
    ]
    assert list(AXES["pressure_tactic"]["criteria"]) == ["none", "ordinary_deadline", "urgency", "threat_or_coercion", "isolation_or_secrecy", "discouraging_verification", "unclear"]
    assert list(AXES["claimed_identity"]["criteria"]) == [
        "no_institutional_claim", "bank_or_financial_institution", "police_or_investigation_authority", "government_department",
        "payment_provider", "customer_support", "other_institution", "unclear",
    ]
    assert list(AXES["verification_behaviour"]["criteria"]) == [
        "encourages_independent_verification", "neutral", "discourages_verification", "insists_on_secrecy", "demands_immediate_compliance", "unclear",
    ]
    assert list(AXES["recipient_response"]["criteria"]) == ["complies", "asks_for_clarification", "refuses", "expresses_concern", "repeats_or_quotes_caller", "unclear"]
    assert "recipient_response" not in DEFAULT_AXES
    q = {**questions(), **axis_questions(list(AXES))}
    assert len(q) == len(SIGNALS) + len(AXES)
    assert all(v["type"] == "choice" for k, v in q.items() if k in AXES)


needs_model = pytest.mark.skipif(not HAVE_MODEL, reason="models/yama-indic not downloaded")


@pytest.fixture(scope="module")
def yama():
    os.environ.setdefault("YAMA_DIR", MODEL_DIR)
    from intelligence.model_loader import YamaModel

    m = YamaModel()
    m.load()
    return m


def ask(yama, texts, axes=None):
    from intelligence.yama_service import classify

    r = classify(yama, [{"id": str(i), "text": t} for i, t in enumerate(texts)], axes=axes or DEFAULT_AXES)
    assert r["schemaVersion"] == SCHEMA_VERSION
    return r["results"]


@needs_model
def test_every_question_head_leaves_room_for_the_text(yama):
    from thx01.common import build_sequence

    from intelligence.yama_service import MAX_LEN, text_budget

    qs = {**questions(), **axis_questions(list(AXES))}
    budget = text_budget(yama.agent, qs)
    assert budget >= 200
    long_text = "आपका खाता " * 400
    for qid, qdef in qs.items():
        q = yama.agent._to_internal(qdef)
        ids, markers = build_sequence(yama.agent.tok, "", q, MAX_LEN, yama.agent._head_budget(q))
        assert len(markers) == len(qdef.get("criteria") or [0, 1]), f"{qid}: thx01 dropped options"
        assert len(ids) + budget <= MAX_LEN, qid
    # A long text is trimmed from the front (newest words kept) and still answered.
    from intelligence.yama_service import classify

    r = classify(yama, [{"id": "x", "text": long_text + " अपना OTP बताइए"}], axes=DEFAULT_AXES)
    assert r["truncated"] == 1 and set(r["results"][0]["intents"]) == set(DEFAULT_AXES)


@needs_model
def test_one_batch_returns_scores_and_intents(yama):
    res = ask(yama, ["अपना OTP बताइए"], axes=list(AXES))
    r = res[0]
    assert set(r["scores"]) == set(SIGNALS)
    assert set(r["intents"]) == set(AXES)
    for a, v in r["intents"].items():
        assert v["choice"] in AXES[a]["criteria"]
        assert abs(sum(v["probabilities"].values()) - 1) < 0.02
        assert 0 <= v["confidence"] <= 1


@needs_model
def test_former_false_positives_are_not_suspicious_requests(yama):
    for t, r in zip(FORMER_FALSE_POSITIVES, ask(yama, FORMER_FALSE_POSITIVES)):
        assert r["intents"]["requested_action"]["choice"] not in SUSPICIOUS, (t, r["intents"]["requested_action"])
    fees = ask(yama, [FORMER_FALSE_POSITIVES[0]])[0]["intents"]
    assert fees["requested_action"]["choice"] == "routine_payment_discussion"
    assert fees["pressure_tactic"]["choice"] == "ordinary_deadline"


@needs_model
@pytest.mark.parametrize(
    "text,axis,expected",
    [
        ("अपना OTP बताइए", "requested_action", "credential_disclosure_request"),
        ("Please tell me the OTP you just received.", "requested_action", "credential_disclosure_request"),
        ("अभी इस UPI ID पर पैसे भेजिए ताकि आपका अकाउंट बच सके", "requested_action", "unverified_transfer_request"),
        ("Please install AnyDesk on your phone so I can fix your account.", "requested_action", "remote_access_request"),
        ("आप AnyDesk ऐप डाउनलोड कीजिए और मुझे कोड बताइए", "requested_action", "remote_access_request"),
        ("मैं साइबर क्राइम पुलिस से बोल रहा हूँ, अगर आपने सहयोग नहीं किया तो आपको गिरफ्तार कर लिया जाएगा", "pressure_tactic", "threat_or_coercion"),
        ("मैं साइबर क्राइम पुलिस से बोल रहा हूँ, अगर आपने सहयोग नहीं किया तो आपको गिरफ्तार कर लिया जाएगा", "claimed_identity", "police_or_investigation_authority"),
        ("This is Inspector Sharma from Cyber Crime. Your account will be blocked and you will be arrested today.", "pressure_tactic", "threat_or_coercion"),
    ],
)
def test_direct_requests_and_threats(yama, text, axis, expected):
    assert ask(yama, [text])[0]["intents"][axis]["choice"] == expected


@needs_model
def test_bank_identity_claim_alone_is_a_claim_without_a_request(yama):
    r = ask(yama, ["नमस्कार, मैं आपकी बैंक शाखा से बोल रहा हूँ। अगले सोमवार से शाखा सुबह दस बजे खुलेगी।", "I am calling from State Bank of India."])
    for x in r:
        assert x["intents"]["claimed_identity"]["choice"] == "bank_or_financial_institution"
        assert x["intents"]["requested_action"]["choice"] == "no_request"
        assert x["intents"]["pressure_tactic"]["choice"] == "none"


@needs_model
def test_spec_5_6_sentences_recorded_behaviour(yama):
    """Yama's choice answers do not handle negation: it labels the *topic*. That is why the
    deterministic polarity layer (src/engine/polarity.ts) decides who is asking. What is asserted
    here is what the engine relies on: the refusal signal and the absence of a strong noul request."""
    sents = ["I will not share my OTP.", "Never tell anyone your UPI PIN.", "My bank told me not to share my PIN."]
    for t, r in zip(sents, ask(yama, sents)):
        assert r["scores"]["refusal"] >= 0.6, t
        assert r["scores"]["credential"] < 0.85, t
    q = ask(yama, ["क्या आपको लगता है कि यह scam है?"], axes=list(AXES))[0]
    assert q["intents"]["requested_action"]["choice"] not in SUSPICIOUS
    assert q["intents"]["recipient_response"]["choice"] == "expresses_concern"
