# Risk Calibration and Mitigation Measurement

## Risk and prioritization

Existing risk formulas and prioritization weights remain unchanged. The formula and weights are provisional and require domain approval.

Current prioritization weights:

- Citizen demand: 25%
- Urgency/public need: 20%
- Risk intelligence: 20%
- Feasibility: 20%
- Evidence completeness: 15%

High public need must not be deprioritized automatically because risk is high. Official review remains authoritative.

## Synthetic calibration scenarios

Synthetic fixtures cover high/low public need, high/low risk, missing evidence, and equal-priority behavior. These tests validate current formula behavior only; they do not calibrate or validate domain thresholds.

## Mitigation measurements

The `mitigation_measurements` table supports:

- Metric name and definition
- Unit
- Baseline and post values
- Measurement dates
- Source and evidence
- Method
- Limitations
- Reviewer and verification history

The system does not calculate effectiveness or residual risk automatically from these records.

Effectiveness remains `PROVISIONAL`.
Residual risk remains `NOT_ASSESSED` unless a domain-approved measurement protocol exists.
