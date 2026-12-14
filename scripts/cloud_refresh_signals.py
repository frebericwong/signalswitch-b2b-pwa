#!/usr/bin/env python3
"""
6-Hour Automated Cloud Signal Refresher for SignalSwitch.ai B2B Commercial PWA.

Uses Python stdlib only (`urllib.request`, `json`, `re`, `time`), honest User-Agent,
0.75s polite delay, official unauthenticated HN Algolia & Dev.to APIs, and 3-layer
deterministic HK$0 regex pre-filtering. Zero login-wall scraping, zero PII.
"""

from __future__ import annotations

import argparse
import html
import json
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

BUNDLE_PATH = Path(__file__).resolve().parent.parent / "data" / "signals_bundle.json"
USER_AGENT = "SignalSwitchBot/2.0 (+https://frebericwong.github.io/signalswitch-b2b-pwa/)"
POLITE_DELAY_SECONDS = 0.75
MAX_SIGNALS = 24
MAX_SNIPPET_CHARS = 280

DEFAULT_QUERIES: Tuple[str, ...] = (
    "alternative to",
    "too expensive",
    "Brand24",
    "Clay",
    "Typeform",
    "HubSpot",
    "Mailchimp",
    "GA4",
    "Jira",
)

NOISE_EXCLUDE_PATTERNS: Tuple[re.Pattern[str], ...] = (
    re.compile(
        r"\b(who is hiring|who wants to be hired|we are hiring|hiring\s*:|job opening|"
        r"open role|open position|seeking engineer|software engineer intern|apply now|"
        r"full[- ]time remote|salary range|equity package|recruiting for)\b",
        re.IGNORECASE,
    ),
    re.compile(r"\[hiring\]|\[dead\]|\[flagged\]", re.IGNORECASE),
    re.compile(r"\btypeorm\b", re.IGNORECASE),
    re.compile(
        r"\b(pottery|pots|ceramic|ceramics|kiln|porcelain|terracotta|sculpt|sculpting|sculpture|"
        r"polymer clay|modeling clay|air[- ]dry clay|clay court|tennis|french open|roland garros|"
        r"earthenware|stoneware|wheel throwing|glaze|slipware|loam|adobe|kaolin|bentonite|"
        r"clay mask|skincare|art class|art project|craft|crafts|clay pigeon|clay shooting|"
        r"clay tablet|play[- ]doh|brick|mud|soil)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(airdrop|memecoin|token presale|pump\.fun|ga4 exam answers|analytics certification)\b",
        re.IGNORECASE,
    ),
)

COMPETITOR_RULES: Tuple[Tuple[str, str, str, re.Pattern[str]], ...] = (
    ("ga4", "analytics_ga4", "Google Analytics 4 (GA4)", re.compile(r"\b(?:ga4|google\s+analytics(?:\s*4)?|firebase\s+analytics)\b", re.IGNORECASE)),
    ("typeform", "forms_typeform", "Typeform", re.compile(r"\btypeform\b", re.IGNORECASE)),
    ("hubspot", "crm_email_hubspot", "HubSpot", re.compile(r"\bhubspot\b", re.IGNORECASE)),
    ("mailchimp", "crm_email_hubspot", "Mailchimp", re.compile(r"\bmailchimp\b", re.IGNORECASE)),
    ("brand24", "gtm_listening_clay", "Brand24", re.compile(r"\bbrand24\b", re.IGNORECASE)),
    ("clay", "gtm_listening_clay", "Clay.com", re.compile(r"\bclay(?:\.com)?\b", re.IGNORECASE)),
    ("f5bot", "gtm_listening_clay", "F5Bot", re.compile(r"\bf5bot\b", re.IGNORECASE)),
    ("gummysearch", "gtm_listening_clay", "GummySearch", re.compile(r"\bgummysearch\b", re.IGNORECASE)),
    ("jira", "crm_email_hubspot", "Jira", re.compile(r"\bjira\b", re.IGNORECASE)),
)

_MENTION_DOMAIN_RE = re.compile(r"\bmention\.com\b", re.IGNORECASE)
_MENTION_CAP_RE = re.compile(r"(?<![a-zA-Z])Mention(?![a-zA-Z])")
_MENTION_VERB_PREFIX_RE = re.compile(
    r"\b(?:to|not to|did i|didn't|don't|forgot to|worth a|special|honorable)\s+mention\b",
    re.IGNORECASE,
)
_MENTION_SAAS_CONTEXT_RE = re.compile(
    r"\b(alternative|brand24|social listening|media monitoring|scrapers|\$599|pricing)\b",
    re.IGNORECASE,
)

PAIN_CHURN_PATTERNS: Tuple[Tuple[str, re.Pattern[str]], ...] = (
    ("alternative_intent", re.compile(r"\balternatives?(?:\s+to)?\b|\bsimilar to\b|\bopen[- ]source equivalent\b|\bthird option\b", re.IGNORECASE)),
    (
        "pricing_pain",
        re.compile(
            r"\b(too expensive|way too expensive|overpriced|price hike|pricing hike|hiked|"
            r"raised prices?|price increase|cost explosion|credit burn|billing shock|unaffordable|"
            r"expensive|markup|costly|steep|felt too much|first[- ]year bill)\b|"
            r"\$\s?\d{2,4}\s*/\s*mo(?:nth)?|save(?:s)?\s+(?:over\s+)?\$\d+",
            re.IGNORECASE,
        ),
    ),
    (
        "onboarding_or_usage_tax",
        re.compile(
            r"\b(mandatory|non-negotiable)\b.{0,30}\b(setup|onboarding|fee|charge)\b|"
            r"\b(response[- ]based|response\s+(?:cap|limit|tax)|usage caps?|paywall|unremovable branding)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "churn_migration",
        re.compile(
            r"\b(switch(?:ing)?\s+(?:from|away|off|to)|migrat(?:e|ing|ion)|replac(?:e|ing|es)|"
            r"ditch(?:ing)?|leaving|churn(?:ing)?|cancel(?:l)?(?:ing|ed)?|outgrew|wound down|shutting down|"
            r"kiss of death)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "ux_or_noise_frustration",
        re.compile(
            r"\b(fed up|frustrat(?:ed|ing)|tired of|so bad|sucks|terrible|broken|bloated|"
            r"overkill|falls short|blind\s?spot|data loss|cookie banner|cookie[- ]?less|"
            r"ad[- ]blockers?|privacy blockers?|irrelevant|alert fatigue|noise|false[- ]positive)\b",
            re.IGNORECASE,
        ),
    ),
)

_SHORTENER_RE = re.compile(
    r"(?:https?://)?\b(?:bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|is\.gd|rb\.gy|cutt\.ly)(?:/[^\s\)\]>\"']*)?",
    re.IGNORECASE,
)
_EMAIL_PII_RE = re.compile(r"[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+")
_CJK_RE = re.compile(r"[\u4e00-\u9fff]")

TRIGGER_LABELS = {
    "PRICE_HIKE_SHOCK": "Price Hike & Tier Cliff",
    "MANDATORY_ONBOARDING_FEE": "Mandatory Setup & Contract Lock-In",
    "QUOTA_CREDIT_TAX": "Usage Cap & Credit Burn Tax",
    "COMPLIANCE_DATA_GAP": "EU Privacy & Attribution Gap",
    "UX_BLOAT_CHURN": "Enterprise Bloat & Workflow Friction",
}

TRIGGER_PERSONAS = {
    "PRICE_HIKE_SHOCK": "SaaS Founder / Finance & Ops Lead",
    "MANDATORY_ONBOARDING_FEE": "VP Marketing / Growth Lead",
    "QUOTA_CREDIT_TAX": "Head of RevOps / Growth Agency",
    "COMPLIANCE_DATA_GAP": "Privacy / Analytics Lead",
    "UX_BLOAT_CHURN": "SaaS Founder / Product Lead",
}


def strip_html(raw: str) -> str:
    text = html.unescape(raw or "")
    text = re.sub(r"<[^>]+>", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def scrub_pii_and_shorteners(text: str) -> str:
    cleaned = _EMAIL_PII_RE.sub("[redacted]", text or "")
    cleaned = _SHORTENER_RE.sub("", cleaned)
    cleaned = _CJK_RE.sub("", cleaned)
    return re.sub(r"\s+", " ", cleaned).strip()


def truncate_280(text: str) -> str:
    cleaned = scrub_pii_and_shorteners(text)
    if len(cleaned) <= MAX_SNIPPET_CHARS:
        return cleaned
    return cleaned[: MAX_SNIPPET_CHARS - 3].rstrip() + "..."


def http_get_json(url: str, timeout: float = 8.0) -> Any:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def evaluate_3layer_prefilter(raw_item: Dict[str, Any]) -> Tuple[bool, str, List[str], List[str], str, str]:
    blob = " ".join(
        [
            str(raw_item.get("title") or ""),
            str(raw_item.get("quote_snippet") or ""),
        ]
    ).strip()
    if not blob:
        return False, "no_target_competitor_match", [], [], "", ""

    for noise_re in NOISE_EXCLUDE_PATTERNS:
        if noise_re.search(blob):
            return False, "noise_regex_excluded", [], [], "", ""

    matched_slugs: List[str] = []
    inferred_cat = ""
    comp_display = ""
    for slug, cat, disp, pat in COMPETITOR_RULES:
        if pat.search(blob):
            matched_slugs.append(slug)
            if not inferred_cat:
                inferred_cat = cat
                comp_display = disp

    if _MENTION_DOMAIN_RE.search(blob) or (
        _MENTION_CAP_RE.search(blob)
        and _MENTION_SAAS_CONTEXT_RE.search(blob)
        and not _MENTION_VERB_PREFIX_RE.search(blob)
    ):
        matched_slugs.append("mention")
        if not inferred_cat:
            inferred_cat = "gtm_listening_clay"
            comp_display = "Mention"

    if not matched_slugs:
        return False, "no_target_competitor_match", [], [], "", ""

    matched_pains: List[str] = []
    for pain_name, pain_re in PAIN_CHURN_PATTERNS:
        if pain_re.search(blob):
            matched_pains.append(pain_name)

    if not matched_pains:
        return False, "no_churn_or_pain_intent", matched_slugs, [], inferred_cat, comp_display

    return True, "", matched_slugs, matched_pains, inferred_cat, comp_display


def classify_trigger(text: str) -> Dict[str, str]:
    low = text.lower()
    if any(k in low for k in ("3000", "3,000", "onboarding", "mandatory", "non-negotiable", "annual contract", "lock-in")):
        code = "MANDATORY_ONBOARDING_FEE"
    elif any(k in low for k in ("cookie", "gdpr", "ad-blocker", "privacy", "hash", "stripe", "attribution")):
        code = "COMPLIANCE_DATA_GAP"
    elif any(k in low for k in ("response", "usage cap", "paywall", "credit", "alerts", "limit")):
        code = "QUOTA_CREDIT_TAX"
    elif any(k in low for k in ("expensive", "price hike", "hiked", "markup", "cost", "$")):
        code = "PRICE_HIKE_SHOCK"
    else:
        code = "UX_BLOAT_CHURN"

    return {
        "trigger_code": code,
        "trigger_label": TRIGGER_LABELS[code],
        "buyer_persona": TRIGGER_PERSONAS[code],
    }


def build_enriched_signal(
    raw_item: Dict[str, Any],
    matched_slugs: List[str],
    matched_pains: List[str],
    category: str,
    comp_display: str,
) -> Dict[str, Any]:
    title = scrub_pii_and_shorteners(raw_item["title"])
    quote_snippet = truncate_280(raw_item["quote_snippet"])
    author = re.sub(r"[^a-zA-Z0-9_.-]", "", str(raw_item.get("author") or "founder"))[:40] or "founder"
    blob = f"{title} {quote_snippet}"
    meta = classify_trigger(blob)

    intent_score = min(92, 68 + 6 * len(matched_pains) + (6 if "pricing_pain" in matched_pains else 0))
    primary_slug = matched_slugs[0]

    founder_peer = scrub_pii_and_shorteners(
        f"Appreciate the candid breakdown on {comp_display} (@{author}). Teams switching away from legacy suites "
        f"usually win early traction by publishing a transparent side-by-side TCO + setup comparison page for active switchers."
    )
    tco_roi = scrub_pii_and_shorteners(
        f"Hi @{author} — running the 1-year TCO math against {comp_display}: eliminating enterprise lock-in, "
        f"per-seat bloat, and usage taxes cuts annual spend dramatically while keeping compliance 100% public-API clean."
    )
    agency_abm = scrub_pii_and_shorteners(
        f"Hey @{author} — for RevOps and growth agencies tracking {comp_display} churn ({meta['trigger_label']}), "
        f"routing verified public buyer threads directly into HubSpot/Pipedrive/Attio creates ad-free pipeline."
    )

    return {
        "id": raw_item["id"],
        "source_platform": raw_item["source_platform"],
        "source_url": raw_item["source_url"],
        "author": author,
        "author_handle": author,
        "published_at": raw_item["published_at"],
        "title": title,
        "quote_snippet": quote_snippet,
        "category": category or "gtm_listening_clay",
        "intent_score": intent_score,
        "pain_tag": "_".join(matched_pains[:2]) or "competitor_pain",
        "recommended_reply_draft": founder_peer,
        "vs_competitor_name": comp_display,
        "vs_savings_note": f"Captured via 100% official {raw_item['source_platform']} public API after HK$0 regex prefilter.",
        "data_provenance": "live_public_api",
        "incumbent_slug": primary_slug,
        "matched_incumbents": matched_slugs,
        "trigger_code": meta["trigger_code"],
        "trigger_label": meta["trigger_label"],
        "buyer_persona": meta["buyer_persona"],
        "deal_stage": "Signal Captured — Ready for Outreach",
        "b2b_playbooks": {
            "founder_peer": founder_peer,
            "tco_roi": tco_roi,
            "agency_abm": agency_abm,
        },
    }


def fetch_public_candidates() -> Tuple[List[Dict[str, Any]], List[str]]:
    candidates: Dict[str, Dict[str, Any]] = {}
    errors: List[str] = []

    for idx, q in enumerate(DEFAULT_QUERIES):
        if idx > 0:
            time.sleep(POLITE_DELAY_SECONDS)
        url = (
            "https://hn.algolia.com/api/v1/search_by_date?"
            + urllib.parse.urlencode({"query": q, "hitsPerPage": 8})
        )
        try:
            payload = http_get_json(url)
            for hit in payload.get("hits", []):
                oid = str(hit.get("objectID") or "").strip()
                if not oid:
                    continue
                src_url = f"https://news.ycombinator.com/item?id={oid}"
                if src_url in candidates:
                    continue
                title = strip_html(str(hit.get("title") or hit.get("story_title") or ""))
                body = strip_html(str(hit.get("story_text") or hit.get("comment_text") or title))
                if not title:
                    title = truncate_280(body)
                if not title:
                    continue
                candidates[src_url] = {
                    "id": f"hn_{oid}",
                    "source_platform": "hackernews",
                    "source_url": src_url,
                    "author": str(hit.get("author") or "founder"),
                    "published_at": str(hit.get("created_at") or time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())),
                    "title": title,
                    "quote_snippet": truncate_280(body or title),
                }
        except Exception as exc:
            errors.append(f"hn:{q}:{exc}")

    time.sleep(POLITE_DELAY_SECONDS)
    try:
        dev_items = http_get_json("https://dev.to/api/articles?tag=saas&per_page=15")
        if isinstance(dev_items, list):
            for art in dev_items:
                art_id = str(art.get("id") or "").strip()
                src_url = str(art.get("url") or "").strip()
                if not art_id or not src_url or src_url in candidates:
                    continue
                user_obj = art.get("user") if isinstance(art.get("user"), dict) else {}
                title = strip_html(str(art.get("title") or ""))
                desc = strip_html(str(art.get("description") or title))
                if not title:
                    continue
                candidates[src_url] = {
                    "id": f"devto_{art_id}",
                    "source_platform": "devto",
                    "source_url": src_url,
                    "author": str(user_obj.get("username") or "devto_author"),
                    "published_at": str(art.get("published_at") or time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())),
                    "title": title,
                    "quote_snippet": truncate_280(desc or title),
                }
    except Exception as exc:
        errors.append(f"devto:{exc}")

    return list(candidates.values()), errors


def refresh_bundle(dry_run: bool = False) -> Dict[str, Any]:
    if not BUNDLE_PATH.exists():
        raise SystemExit(f"Missing bundle file: {BUNDLE_PATH}")

    bundle = json.loads(BUNDLE_PATH.read_text(encoding="utf-8"))
    existing_signals: List[Dict[str, Any]] = list(bundle.get("signals") or [])
    existing_by_id = {s["id"]: s for s in existing_signals}
    existing_urls = {s["source_url"] for s in existing_signals}

    raw_candidates, errors = fetch_public_candidates()
    breakdown = {
        "no_target_competitor_match": 0,
        "noise_regex_excluded": 0,
        "no_churn_or_pain_intent": 0,
    }
    newly_passed: List[Dict[str, Any]] = []

    for raw in raw_candidates:
        passed, reason, slugs, pains, cat, comp_disp = evaluate_3layer_prefilter(raw)
        if not passed:
            breakdown[reason] = breakdown.get(reason, 0) + 1
            continue
        if raw["id"] in existing_by_id or raw["source_url"] in existing_urls:
            continue
        sig = build_enriched_signal(raw, slugs, pains, cat, comp_disp)
        if len(sig["quote_snippet"]) <= MAX_SNIPPET_CHARS:
            newly_passed.append(sig)
            existing_by_id[sig["id"]] = sig
            existing_urls.add(sig["source_url"])

    # Merge cleanly: prepend at most 4 high-signal fresh hits while preserving curated high-intent baseline at 24 signals
    merged = (newly_passed[:4] + existing_signals)[:MAX_SIGNALS]
    # Keep high-value baseline if newly_passed is empty; ensure exact schema invariants
    if len(merged) < len(existing_signals):
        merged = existing_signals

    total_scanned = len(raw_candidates)
    dropped = max(0, total_scanned - len(newly_passed))
    drop_pct = round((dropped / total_scanned) * 100.0, 2) if total_scanned > 0 else bundle["prefilter_stats"]["noise_drop_rate_pct"]

    summary = {
        "dry_run": dry_run,
        "raw_candidates_scanned": total_scanned,
        "newly_passed": len(newly_passed),
        "noise_drop_rate_pct": drop_pct,
        "total_signals_in_bundle": len(merged),
        "incumbents_preserved": len(bundle.get("incumbents") or []),
        "outreach_packets_preserved": len(bundle.get("outreach_packets") or []),
        "errors": errors,
    }

    if not dry_run and newly_passed:
        bundle["generated_at_utc"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        bundle["signals"] = merged
        bundle["signals_count"] = len(merged)
        bundle["prefilter_stats"] = {
            "unique_raw_items_scanned": total_scanned,
            "noise_dropped_by_regex": dropped,
            "noise_drop_rate_pct": drop_pct,
            "passed_regex_prefilter": len(newly_passed),
            "llm_spend_hkd": 0.0,
            "drop_reason_breakdown": breakdown,
        }
        raw_out = json.dumps(bundle, ensure_ascii=False, indent=2) + "\n"
        # Safety checks before persisting
        assert not _EMAIL_PII_RE.search(raw_out), "Refused write: email PII detected"
        assert not _CJK_RE.search(raw_out), "Refused write: CJK detected"
        BUNDLE_PATH.write_text(raw_out, encoding="utf-8")

    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="Refresh SignalSwitch.ai B2B PWA signal bundle.")
    parser.add_argument("--dry-run", action="store_true", help="Fetch and validate without modifying signals_bundle.json.")
    args = parser.parse_args()
    result = refresh_bundle(dry_run=args.dry_run)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
