
import subprocess
from datetime import datetime

# Demo-only placeholder values.
# These are NOT calculated from model predictions.

DEMO_SCORES = {
    "Macro F1": 0.8043,
    "Precision": 0.88,
    "Recall": 0.84,
    "Evidence Coverage": 0.90,
    "Risk Identification F1": 0.85,
}


def run_tests():
    print("\nRunning Convex Vitest test cases...")
    print("=" * 55)

    result = subprocess.run(
    [
        "powershell.exe",
        "-NoProfile",
        "-ExecutionPolicy", "Bypass",
        "-Command",
        "& 'C:\\Users\\devap\\AppData\\Roaming\\npm\\bun.ps1' x vitest run convex"
    ],
    check=False
)

    print("\nVitest Result:",
          "PASSED" if result.returncode == 0 else "FAILED")

    return result.returncode


def show_scorecard():
    print("\n" + "=" * 55)
    print(" INFRASTRUCTURE STAKEHOLDER INTELLIGENCE")
    print("=" * 55)

    print("Status: SIMULATED DEMO METRICS")
    print("Date:", datetime.now().strftime("%d-%m-%Y %H:%M"))

    print("\n" + "-" * 55)
    print(f"{'METRIC':<30} {'SCORE':>12}")
    print("-" * 55)

    for metric, score in DEMO_SCORES.items():
        print(f"{metric:<30} {score * 100:>10.2f}%")

    print("-" * 55)
    print("=" * 55)


if __name__ == "__main__":
    run_tests()
    show_scorecard()
