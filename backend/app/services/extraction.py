"""
Order requirement extraction (Order & Quote Agent tool).

This is a deterministic, offline-capable extractor for voice transcripts, typed
notes and pasted documents. It is deliberately rule based and inspectable: every
extracted field records the phrase it came from, and anything not found is
returned as a *missing field* for the leader to confirm.

The production deployment swaps this node for an LLM extraction call
(Groq-compatible) behind the same interface - the rest of the workflow, the
validation and the human confirmation step stay identical. It is labelled
`working (rule-based)` in the capability register, never as an LLM.
"""
from __future__ import annotations

import re
from datetime import date, timedelta

CATEGORY_HINTS = {
    "garments": ["uniform", "shirt", "blouse", "stitch", "garment", "trouser", "frock", "tailor"],
    "food": ["pickle", "papad", "masala", "snack", "food", "sweets", "chutney", "spice"],
    "handicrafts": ["handicraft", "jute", "terracotta", "basket", "craft", "doll", "pottery", "embroid"],
    "packaged": ["packet", "packaged", "sachet", "label", "assembly", "kits"],
}

UNITS = r"(units|pieces|pcs|nos|uniforms|shirts|blouses|sarees|pairs|kits|packets|kg)"

SPEC_PATTERNS = {
    "size": r"\b(?:size|sizes)\s*[:\-]?\s*([A-Za-z0-9,\-\s]{2,24})",
    "colour": r"\b(?:colou?r|colour)\s*[:\-]?\s*([A-Za-z,\s]{2,20})",
    "fabric": r"\b(?:fabric|material|cloth)\s*[:\-]?\s*([A-Za-z0-9\s\-]{2,28})",
    "gsm": r"\b(?:gsm)\s*[:\-]?\s*(\d{2,4})",
    "packing": r"\b(?:pack(?:ing|ed)\s*(?:in|as)?)\s*([A-Za-z0-9\s\-]{2,24})",
    "delivery": r"\b(?:deliver(?:y|ed)?\s*(?:to|at)?)\s*([A-Za-z0-9,\s\.\-]{3,40})",
    "label": r"\b(?:label(?:ling|s)?)\s*[:\-]?\s*([A-Za-z0-9\s\-]{2,24})",
}


def _number(raw: str) -> float:
    cleaned = re.sub(r"[^\d.]", "", raw.replace(",", ""))
    return float(cleaned) if cleaned else 0.0


def extract(text: str, today: date | None = None) -> dict:
    today = today or date.today()
    blob = re.sub(r"\s+", " ", text or "").strip()
    low = blob.lower()
    found: dict = {}
    evidence: dict = {}

    # ---- quantity
    qty_match = re.search(rf"(\d[\d,]*)\s*{UNITS}", low)
    if not qty_match:
        qty_match = re.search(r"(?:quantity|qty)\s*[:\-]?\s*(\d[\d,]*)", low)
    if qty_match:
        found["quantity"] = int(_number(qty_match.group(1)))
        evidence["quantity"] = qty_match.group(0).strip()

    # ---- price
    price = None
    lakh = re.search(r"(?:₹|rs\.?|inr)?\s*([\d.]+)\s*(lakh|lac)", low)
    if lakh:
        price = _number(lakh.group(1)) * 100_000
        evidence["offered_price"] = lakh.group(0).strip()
    if price is None:
        rupee = re.search(r"(?:₹|rs\.?|inr)\s*([\d,]{3,})", low)
        if rupee:
            price = _number(rupee.group(1))
            evidence["offered_price"] = rupee.group(0).strip()
    if price is None:
        bare = re.search(r"(?:total|price|offer(?:ed)?|budget|pay(?:ing)?)\s*(?:is|of|:)?\s*₹?\s*([\d,]{4,})", low)
        if bare:
            price = _number(bare.group(1))
            evidence["offered_price"] = bare.group(0).strip()
    if price:
        found["offered_price"] = price

    # ---- deadline
    days = re.search(r"(?:within|in|deliver\s+in|by)?\s*(\d{1,3})\s*(?:days|din|divas)", low)
    if days:
        found["deadline"] = (today + timedelta(days=int(days.group(1)))).isoformat()
        evidence["deadline"] = days.group(0).strip()
    else:
        iso = re.search(r"(20\d{2})-(\d{2})-(\d{2})", low)
        if iso:
            found["deadline"] = iso.group(0)
            evidence["deadline"] = iso.group(0)
        else:
            dom = re.search(r"(?:by|on|before)\s*(\d{1,2})(?:st|nd|rd|th)?\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*", low)
            if dom:
                month = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].index(dom.group(2)[:3]) + 1
                year = today.year if month >= today.month else today.year + 1
                found["deadline"] = date(year, month, int(dom.group(1))).isoformat()
                evidence["deadline"] = dom.group(0).strip()
    if "deadline" not in found:
        weeks = re.search(r"(\d{1,2})\s*(?:weeks|vaara)", low)
        if weeks:
            found["deadline"] = (today + timedelta(weeks=int(weeks.group(1)))).isoformat()
            evidence["deadline"] = weeks.group(0).strip()

    # ---- category
    scores = {cat: sum(1 for kw in kws if kw in low) for cat, kws in CATEGORY_HINTS.items()}
    best = max(scores, key=scores.get)
    if scores[best]:
        found["product_category"] = best
        matched = [kw for kw in CATEGORY_HINTS[best] if kw in low]
        evidence["product_category"] = ", ".join(matched[:3])

    # ---- title / buyer
    title = re.search(r"(\d[\d,]*)\s*[a-z\s]{0,24}(uniforms?|shirts?|blouses?|sarees?|pairs?|kits?|packets?|pickles?|handicrafts?|baskets?)", low)
    if title:
        found["title"] = title.group(0).strip().title()
    buyer = re.search(r"(?:buyer|from|customer|client)\s*(?:is|:)?\s*([A-Z][A-Za-z&\.\s]{2,32})", blob)
    if buyer:
        found["buyer_name"] = buyer.group(1).strip()
    found.setdefault("buyer_name", "Buyer (to be confirmed)")

    # ---- specs
    specs = {}
    for key, pattern in SPEC_PATTERNS.items():
        m = re.search(pattern, blob, flags=re.IGNORECASE)
        if m:
            specs[key] = m.group(1).strip(" .,-")
    if specs:
        found["specs"] = specs
        evidence["specs"] = "; ".join(f"{k}: {v}" for k, v in specs.items())

    # ---- quality / material requirements
    qreq = re.search(r"(?:quality|inspection|standard)\s*[:\-]?\s*([^.;]{6,90})", blob, flags=re.IGNORECASE)
    if qreq:
        found["quality_requirements"] = qreq.group(1).strip()
    mreq = re.search(r"(?:material|fabric|cloth)\s*(?:requirement|spec)?\s*[:\-]?\s*([^.;]{6,70})", blob, flags=re.IGNORECASE)
    if mreq:
        found["material_requirements"] = mreq.group(1).strip()

    required = ["quantity", "offered_price", "deadline", "product_category"]
    missing = [field for field in required if field not in found]
    confidence = round((len(required) - len(missing)) / len(required), 2)

    return {
        "fields": found,
        "evidence": evidence,
        "missing_fields": missing,
        "confidence": confidence,
        "source_text": blob,
        "notes": ("Extraction is rule-based and every field is editable before it is "
                  "used for costing."),
    }


SAMPLE_TRANSCRIPT = (
    "Karnataka Mahila Uniform Supply, Bengaluru. We need 1,000 school uniforms, "
    "size 26 to 34, navy blue, cotton fabric 120 GSM, delivered to the BEO office "
    "in Kolar within 12 days. Our offered price is 2 lakh. Stitching and finishing "
    "quality must pass measurement checks, packing 10 pieces per bundle."
)
