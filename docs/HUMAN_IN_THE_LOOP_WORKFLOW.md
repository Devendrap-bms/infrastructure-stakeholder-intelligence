# Human-in-the-Loop Feedback Review

**Status:** Implemented for analyst/admin review; licence and consent approval remain separately controlled.

## Workflow

1. Citizen or public feedback is submitted and processed.
2. The original text, machine category, confidence, entities, method, and model contract remain preserved.
3. An analyst or administrator submits `accepted`, `corrected`, or `rejected`.
4. A correction reason is stored for every correction/rejection.
5. The human decision becomes appendable audit history.
6. Accepted/corrected examples are not export-eligible until licence and consent status are both `approved`.
7. Dataset export creates append-only export history and returns only approved examples.

## Functions

- `submitHumanReview`
- `approveHumanReviewedDatasetExample`
- `exportApprovedDatasetExamples`
- `updateReviewStatus`

## Data tables

- `human_review_records`
- `verified_dataset_examples`
- `dataset_export_history`

Original predictions remain unchanged in `citizen_feedback` and `ml_classification_results`. Corrections exist only in human-review records and the verified dataset.

## Privacy and export

- Citizens cannot review.
- Cross-department review is denied for analysts.
- Rejected examples are excluded.
- Licence and consent status must be approved.
- Synthetic examples must not be represented as real citizen feedback.
