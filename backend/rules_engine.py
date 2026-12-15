"""Eligibility engine: evaluates one loan application against the active rules.

The decision is computed server-side from the rows stored in
``eligibility_rules``, so deactivating or retuning a rule changes the outcome
without touching the code.
"""

import os
from datetime import date, datetime, timezone

DEFAULT_ANNUAL_RATE = 0.065


def annual_rate() -> float:
    try:
        return float(os.getenv("LOAN_ANNUAL_RATE", DEFAULT_ANNUAL_RATE))
    except ValueError:
        return DEFAULT_ANNUAL_RATE


def age_from_date_of_birth(date_of_birth: date, today: date | None = None) -> int:
    """Whole years between a birth date and today."""
    reference = today or date.today()
    years = reference.year - date_of_birth.year
    if (reference.month, reference.day) < (date_of_birth.month, date_of_birth.day):
        years -= 1
    return years


def monthly_payment(principal: float, months: int, rate: float | None = None) -> float:
    """Fixed-rate annuity, same formula as the frontend estimate."""
    if principal <= 0 or months <= 0:
        return 0.0
    period_rate = (annual_rate() if rate is None else rate) / 12
    if period_rate == 0:
        return principal / months
    return principal * period_rate / (1 - (1 + period_rate) ** -months)


def build_context(row: dict) -> dict:
    """Derive every metric a rule can reference from one joined application row."""
    income = float(row["monthly_income"])
    debt = float(row["total_debt"])
    savings = float(row["savings"])
    amount = float(row["loan_amount"])
    months = int(row["loan_duration"])
    payment = monthly_payment(amount, months)
    debt_ratio = (debt + payment) / income if income > 0 else 1.0

    return {
        "age": age_from_date_of_birth(row["date_of_birth"]),
        "monthly_income": income,
        "total_debt": debt,
        "savings": savings,
        "loan_amount": amount,
        "loan_duration": months,
        "monthly_payment": payment,
        "debt_ratio": debt_ratio,
        "loan_to_income": amount / income if income > 0 else 1_000_000.0,
        "savings_ratio": savings / payment if payment > 0 else 0.0,
        "residual_income": income - debt - payment,
        "missed_payments": int(row["missed_payments"]),
        "number_of_children": int(row["number_of_children"]),
        "has_cdi": 1 if row["has_cdi"] else 0,
        "income_verified": 1 if row["income_verified"] else 0,
        "is_married": 1 if row["is_married"] else 0,
    }


def compare(actual: float, operator: str, threshold: float) -> bool:
    if operator == "<=":
        return actual <= threshold
    if operator == ">=":
        return actual >= threshold
    if operator == "<":
        return actual < threshold
    if operator == ">":
        return actual > threshold
    if operator == "=":
        return abs(actual - threshold) < 1e-9
    if operator == "!=":
        return abs(actual - threshold) >= 1e-9
    return False


def evaluate(rules: list[dict], context: dict) -> dict:
    """Apply every active rule. Inactive rules are counted, never applied."""
    results = []
    skipped = 0
    for rule in rules:
        if not rule["is_active"]:
            skipped += 1
            continue
        actual = context.get(rule["field"])
        threshold = float(rule["value"])
        if actual is None:
            continue
        passed = compare(float(actual), rule["operator"], threshold)
        results.append(
            {
                "ruleId": rule["rule_id"],
                "code": rule["code"],
                "name": rule["name"],
                "field": rule["field"],
                "operator": rule["operator"],
                "value": threshold,
                "unit": rule["unit"] or "",
                "severity": rule["severity"],
                "actual": round(float(actual), 4),
                "passed": passed,
            }
        )

    required_failures = [r["code"] for r in results if r["severity"] == "REQUIRED" and not r["passed"]]
    advisory_failures = [r["code"] for r in results if r["severity"] == "ADVISORY" and not r["passed"]]
    passed_rules = len(results) - len(required_failures) - len(advisory_failures)
    score = max(0, 100 - 28 * len(required_failures) - 7 * len(advisory_failures))

    if required_failures:
        recommendation = "high-risk"
    elif advisory_failures:
        recommendation = "review"
    else:
        recommendation = "strong"

    return {
        "rules": results,
        "activeRules": len(results),
        "skippedInactive": skipped,
        "passedRules": passed_rules,
        "requiredFailures": required_failures,
        "advisoryFailures": advisory_failures,
        "allRequiredPassed": not required_failures,
        "decision": "REJECTED" if required_failures else "APPROVED",
        "recommendation": recommendation,
        "score": score,
        "evaluatedAt": datetime.now(timezone.utc).isoformat(),
    }


def load_rules(cursor) -> list[dict]:
    cursor.execute(
        """SELECT rule_id, code, name, field, operator, value, unit, severity, is_active
           FROM eligibility_rules ORDER BY is_system DESC, severity, rule_id"""
    )
    return cursor.fetchall()


def evaluate_row(cursor, row: dict) -> dict:
    return evaluate(load_rules(cursor), build_context(row))
