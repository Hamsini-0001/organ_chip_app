# Organ-on-Chip Telemetry & Simulation Platform

A full-stack prototype web application designed for real-time microfluidic organ-on-chip telemetry monitoring, rule-based physiological analysis, interactive system simulation, and fluid-control command logging.

---

## System Architecture

The platform follows a modular client-server architecture separating the interactive visualization layer from the telemetry ingestion API:

```text
organ_chip_app/
├── frontend/                  # Client-side web dashboard (HTML5, CSS3, Vanilla JS)
│   ├── index.html             # Primary application entry point
│   └── src/                   # Modular simulation, reporting scripts
└── organ_on_chip_backend/     # FastAPI REST service for telemetry & command logging
    ├── app.py                 # Core API routes and rule-based analysis engine
    ├── requirements.txt       # Python runtime dependencies
    ├── sample_sensor_payload.json
    └── README.md              # Detailed API reference and endpoint specifications
