"""Fields an eligibility rule may reference, with validation bounds.

The keys are the names of the derived metrics built by ``rules_engine`` for one
loan application. The API exposes the same metadata so the Domain Expert's
interface can render the right control for each field.
"""

RULE_FIELDS: dict[str, dict] = {
    "age": {"label": "Applicant age", "kind": "integer", "unit": "years", "min": 18, "max": 120},
    "monthly_income": {"label": "Monthly income", "kind": "number", "unit": "EUR", "min": 0, "max": 10_000_000},
    "total_debt": {"label": "Total monthly debt", "kind": "number", "unit": "EUR", "min": 0, "max": 10_000_000},
    "savings": {"label": "Savings", "kind": "number", "unit": "EUR", "min": 0, "max": 10_000_000},
    "loan_amount": {"label": "Loan amount", "kind": "number", "unit": "EUR", "min": 0, "max": 100_000_000},
    "loan_duration": {"label": "Loan duration", "kind": "integer", "unit": "months", "min": 1, "max": 600},
    "monthly_payment": {"label": "Monthly repayment", "kind": "number", "unit": "EUR", "min": 0, "max": 10_000_000},
    "debt_ratio": {"label": "Debt-to-income ratio", "kind": "number", "unit": "ratio", "min": 0, "max": 10},
    "loan_to_income": {"label": "Loan-to-income ratio", "kind": "number", "unit": "x", "min": 0, "max": 1000},
    "savings_ratio": {"label": "Savings buffer", "kind": "number", "unit": "x", "min": 0, "max": 100},
    "residual_income": {"label": "Residual income", "kind": "number", "unit": "EUR", "min": -10_000_000, "max": 10_000_000},
    "missed_payments": {"label": "Missed payments", "kind": "integer", "unit": "count", "min": 0, "max": 100},
    "number_of_children": {"label": "Number of children", "kind": "integer", "unit": "count", "min": 0, "max": 30},
    "has_cdi": {"label": "Permanent contract (CDI)", "kind": "boolean"},
    "income_verified": {"label": "Income verified", "kind": "boolean"},
    "is_married": {"label": "Married", "kind": "boolean"},
}

OPERATORS = ("<=", ">=", "<", ">", "=", "!=")
BOOLEAN_OPERATORS = ("=", "!=")


def operators_for(field: str) -> tuple[str, ...]:
    spec = RULE_FIELDS.get(field)
    if not spec:
        return ()
    return BOOLEAN_OPERATORS if spec["kind"] == "boolean" else OPERATORS


def field_label(field: str) -> str:
    spec = RULE_FIELDS.get(field)
    return spec["label"] if spec else field


def validate_rule_value(field: str, operator: str, value: float) -> str | None:
    """Return an error message, or None when the triple is valid."""
    spec = RULE_FIELDS.get(field)
    if not spec:
        return f"Unknown rule field '{field}'."
    if operator not in operators_for(field):
        allowed = ", ".join(operators_for(field))
        return f"Operator '{operator}' is not valid for {spec['label']}; use one of {allowed}."
    if spec["kind"] == "boolean":
        if value not in (0, 1):
            return f"{spec['label']} only accepts 0 (no) or 1 (yes)."
        return None
    if spec["kind"] == "integer" and float(value) != int(value):
        return f"{spec['label']} must be a whole number."
    if value < spec["min"] or value > spec["max"]:
        return f"{spec['label']} must be between {spec['min']} and {spec['max']}."
    return None
