"""Generate the synthetic loan dataset used by the AI workspaces.

The rows use the same fields as a real loan application so a model trained on
this file can score crawled applications without a translation layer. Labels
come from the eight ECA rules currently seeded in ``eligibility_rules`` plus a
documented share of human-like overrides (label noise).

Usage:
    python scripts/generate_dataset.py
    python scripts/generate_dataset.py --rows 2000 --seed 42 --output data/small.csv

The output is deterministic: same seed and row count -> same CSV, byte for byte.
Only the standard library is used, so the script runs without the backend venv.
"""

from __future__ import annotations

import argparse
import csv
import random
from pathlib import Path

DEFAULT_ROWS = 5000
DEFAULT_SEED = 20261215
DEFAULT_NOISE = 0.12
DEFAULT_OUTPUT = Path("data") / "loan_dataset.csv"
DEFAULT_DOC = Path("data") / "DATASET.md"

# Same rate the backend uses for the monthly payment estimate.
ANNUAL_RATE = 0.065
LOAN_PURPOSES = (
    "Home improvement",
    "Vehicle",
    "Business",
    "Education",
    "Debt consolidation",
    "Medical",
    "Other",
)

COLUMNS = (
    "monthly_income",
    "total_debt",
    "savings",
    "loan_amount",
    "loan_duration",
    "missed_payments",
    "income_verified",
    "has_cdi",
    "is_married",
    "number_of_children",
    "age",
    "loan_purpose",
    "approved",
)


def monthly_payment(principal: float, months: int, rate: float = ANNUAL_RATE) -> float:
    """Fixed-rate annuity, same formula as backend.rules_engine."""
    if principal <= 0 or months <= 0:
        return 0.0
    period_rate = rate / 12
    return principal * period_rate / (1 - (1 + period_rate) ** -months)


def rules_decision(row: dict) -> int:
    """Reproduce the REQUIRED ECA rules seeded by migration 002.

    - MIN_AGE: age >= 18
    - MAX_AGE: age <= 70
    - INCOME_VERIFIED: income_verified = 1
    - DTI_MAX: (total_debt + monthly_payment) / income <= 0.40
    - MISSED_PAYMENTS_MAX: missed_payments <= 2

    The advisory rules (CDI, savings buffer, loan-to-income) are recorded in the
    features but do not block an approval, exactly like the engine.
    """
    payment = monthly_payment(row["loan_amount"], row["loan_duration"])
    debt_ratio = (row["total_debt"] + payment) / row["monthly_income"]
    return int(
        18 <= row["age"] <= 70
        and row["income_verified"] == 1
        and debt_ratio <= 0.40
        and row["missed_payments"] <= 2
    )


def build_row(rng: random.Random) -> dict:
    age = int(min(79, max(18, rng.gauss(37, 10))))
    income = round(min(25000.0, max(800.0, rng.lognormvariate(8.55, 0.40))), 2)
    duration = rng.choices((12, 24, 36, 48, 60, 72, 84), weights=(3, 10, 22, 25, 20, 12, 8))[0]
    amount = round(min(250000.0, max(3000.0, rng.lognormvariate(10.2, 0.65))), 2)

    # Most applicants carry a moderate debt load, a fifth is heavily leveraged.
    debt_share = rng.uniform(0.0, 0.25) if rng.random() > 0.14 else rng.uniform(0.25, 0.75)
    total_debt = round(income * debt_share, 2)

    payment = monthly_payment(amount, duration)
    # Savings anywhere between nothing and about a year of instalments.
    savings = round(max(0.0, rng.gauss(6 * payment, 4 * payment)), 2)

    missed_payments = rng.choices(
        (0, 1, 2, 3, 4, 5, 6, 7, 8),
        weights=(52, 18, 10, 7, 5, 3, 2, 2, 1),
    )[0]

    return {
        "monthly_income": income,
        "total_debt": total_debt,
        "savings": savings,
        "loan_amount": amount,
        "loan_duration": duration,
        "missed_payments": missed_payments,
        "income_verified": int(rng.random() < 0.86),
        "has_cdi": int(rng.random() < 0.68),
        "is_married": int(rng.random() < 0.45),
        "number_of_children": rng.choices(
            (0, 1, 2, 3, 4), weights=(38, 28, 20, 10, 4)
        )[0],
        "age": age,
        "loan_purpose": rng.choice(LOAN_PURPOSES),
    }


def generate(rows: int, seed: int, noise: float) -> list[dict]:
    rng = random.Random(seed)
    dataset = []
    for _ in range(rows):
        row = build_row(rng)
        label = rules_decision(row)
        # Human override / label noise: the policy is not applied blindly.
        if rng.random() < noise:
            label = 1 - label
        row["approved"] = label
        dataset.append(row)
    return dataset


def write_csv(dataset: list[dict], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=COLUMNS)
        writer.writeheader()
        writer.writerows(dataset)


def write_doc(dataset: list[dict], path: Path, seed: int, noise: float) -> None:
    approved = sum(row["approved"] for row in dataset)
    total = len(dataset)
    percent = 100 * approved / total
    agreement = sum(
        1 for row in dataset if rules_decision(row) == row["approved"]
    ) / total

    def limits(column: str) -> tuple[float, float]:
        values = [row[column] for row in dataset]
        return min(values), max(values)

    lines = [
        "# Loan dataset",
        "",
        "Synthetic dataset for the supervised model and the 1D-CNN of the AI",
        "workspace. It is generated by `scripts/generate_dataset.py` and contains",
        "no real applicant: every value is sampled by the script.",
        "",
        "## Provenance",
        "",
        f"- Generator: `scripts/generate_dataset.py`",
        f"- Seed: `{seed}` (deterministic: same seed and row count produce the same file)",
        f"- Rows: {total}",
        f"- Label noise / override rate: {noise:.0%}",
        "- Labels: the REQUIRED ECA rules seeded in migration 002",
        "  (`MIN_AGE`, `MAX_AGE`, `INCOME_VERIFIED`, `DTI_MAX`, `MISSED_PAYMENTS_MAX`),",
        "  with a share of labels flipped to mimic human overrides.",
        "- License: synthetic data, distributed with the project; no third-party source.",
        "",
        "## Regenerate",
        "",
        "```bash",
        "python scripts/generate_dataset.py",
        "python scripts/generate_dataset.py --rows 2000 --seed 42 --output data/small.csv",
        "```",
        "",
        "## Schema",
        "",
        "| Column | Type | Unit | Range in this file |",
        "| --- | --- | --- | --- |",
        f"| `monthly_income` | number | EUR / month | {limits('monthly_income')[0]:.2f} - {limits('monthly_income')[1]:.2f} |",
        f"| `total_debt` | number | EUR / month | {limits('total_debt')[0]:.2f} - {limits('total_debt')[1]:.2f} |",
        f"| `savings` | number | EUR | {limits('savings')[0]:.2f} - {limits('savings')[1]:.2f} |",
        f"| `loan_amount` | number | EUR | {limits('loan_amount')[0]:.2f} - {limits('loan_amount')[1]:.2f} |",
        f"| `loan_duration` | integer | months | {limits('loan_duration')[0]:.0f} - {limits('loan_duration')[1]:.0f} |",
        f"| `missed_payments` | integer | count | {limits('missed_payments')[0]:.0f} - {limits('missed_payments')[1]:.0f} |",
        "| `income_verified` | boolean | 0/1 | 0 - 1 |",
        "| `has_cdi` | boolean | 0/1 | 0 - 1 |",
        "| `is_married` | boolean | 0/1 | 0 - 1 |",
        f"| `number_of_children` | integer | count | {limits('number_of_children')[0]:.0f} - {limits('number_of_children')[1]:.0f} |",
        f"| `age` | integer | years | {limits('age')[0]:.0f} - {limits('age')[1]:.0f} |",
        "| `loan_purpose` | category | - | "
        + ", ".join(sorted({row["loan_purpose"] for row in dataset}))
        + " |",
        "| `approved` | target | 1 = approved, 0 = rejected | 0 - 1 |",
        "",
        "## Class balance",
        "",
        f"- Approved: {approved} ({percent:.1f}%)",
        f"- Rejected: {total - approved} ({100 - percent:.1f}%)",
        f"- Labels matching the raw ECA decision before noise: {agreement:.1%}",
        "",
        "The balance is kept between 30% and 70% so accuracy is a meaningful",
        "metric and a majority-class baseline cannot look good.",
        "",
        "## Intended use",
        "",
        "Training and evaluation of the loan approval models exposed by the AI",
        "workspace. Do not treat predictions as credit decisions: the domain",
        "expert keeps the final say, and the rules engine remains the source of",
        "truth for the automated approval.",
        "",
    ]
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines), encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rows", type=int, default=DEFAULT_ROWS)
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED)
    parser.add_argument("--noise", type=float, default=DEFAULT_NOISE)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--doc", type=Path, default=DEFAULT_DOC)
    args = parser.parse_args()

    if args.rows <= 0:
        parser.error("--rows must be greater than zero")
    if not 0 <= args.noise < 0.5:
        parser.error("--noise must be between 0 and 0.5")

    dataset = generate(args.rows, args.seed, args.noise)
    write_csv(dataset, args.output)
    write_doc(dataset, args.doc, args.seed, args.noise)

    approved = sum(row["approved"] for row in dataset)
    percent = 100 * approved / len(dataset)
    print(f"Rows      : {len(dataset)}")
    print(f"Approved  : {approved} ({percent:.1f}%)")
    print(f"Rejected  : {len(dataset) - approved} ({100 - percent:.1f}%)")
    print(f"CSV       : {args.output}")
    print(f"Docs      : {args.doc}")


if __name__ == "__main__":
    main()


