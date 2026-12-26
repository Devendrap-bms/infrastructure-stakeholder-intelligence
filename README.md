# Infrastructure Stakeholder Intelligence

An AI-assisted decision-support platform for infrastructure planning. The platform helps administrators analyse project documents, understand multilingual citizen feedback, connect public concerns with infrastructure knowledge, retrieve historical evidence, assess risks and prioritise infrastructure projects.

It supports English, Telugu and Kannada feedback, including Romanized Telugu and Kannada.

**Important:** This platform supports human decision-making. It does not independently approve or reject projects or determine legal compliance.

## Features

- **Project Management:** Create, manage and publish infrastructure projects.
- **Document Intelligence:** Process project documents and extract relevant evidence.
- **Multilingual Citizen Feedback:** Collect and analyse English, Telugu and Kannada feedback, including Romanized text.
- **Knowledge Graph:** Connect projects, evidence, stakeholders and concerns.
- **Historical Evidence:** Retrieve relevant historical infrastructure records.
- **Risk Intelligence:** Assess risks, evidence and mitigation coverage.
- **Project Prioritisation:** Help administrators compare and prioritise projects.
- **Role-Based Access:** Provide separate workflows for citizens and authorised officials.

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js App Router, React, TypeScript |
| UI | Tailwind CSS, shadcn/ui |
| Backend and database | Convex |
| Authentication | Better Auth |
| ML service | Python, FastAPI, PyTorch |
| NLP models | mBERT, XLM-R and supporting models |
| Tooling | Bun, Biome, Git |

## Getting Started

### Prerequisites

- Bun
- Node.js (compatible with the installed Next.js version)
- Python
- A Convex account and development deployment

### 1. Clone the repository

```bash
git clone https://github.com/Devendrap-bms/infrastructure-stakeholder-intelligence.git
cd infrastructure-stakeholder-intelligence
```

### 2. Install frontend dependencies

```bash
bun install
```

### 3. Configure environment variables

Copy `.env.example` to `.env.local` and configure the required Convex and authentication environment variables.

Never commit `.env.local` or expose secrets.

### 4. Start Convex

```bash
bunx convex dev
```

### 5. Start the frontend

```bash
bun dev
```

### 6. Start the ML service

In a separate terminal:

```bash
cd ml-service
python -m venv .venv
```

Activate the virtual environment and install dependencies:

```bash
pip install -r requirements.txt
```

Start FastAPI:

```bash
python -m uvicorn app.main:app --reload
```

The ML service also requires its configured pretrained model assets. Model weights must be provisioned separately and are not included in this Git repository.

## Project Structure

```text
infrastructure-stakeholder-intelligence/
├── convex/                  # Backend functions and database schema
├── ml-service/              # Python ML and NLP service
├── public/                  # Static assets
├── src/
│   ├── app/                 # Next.js routes and pages
│   ├── components/          # UI components
│   ├── hooks/               # React hooks
│   └── lib/                 # Shared utilities
├── .env.example
├── package.json
└── README.md
```

## Branching Strategy

- `main` — Integrated application and release-ready code.
- `develop` — Development integration branch.
- Feature branches — Individual development tasks and changes.

Changes are integrated through pull requests.

## Important Notes

- Configure all required environment variables before deployment.
- Provision ML model weights separately.
- Historical evidence and AI-generated assessments should be reviewed by authorised personnel.
- Do not commit credentials, private datasets or model weights.

## License

Add the project's applicable license before distributing or reusing this software.
