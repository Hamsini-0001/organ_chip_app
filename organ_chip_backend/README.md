# Organ-on-Chip Backend prototype

## Run
Requires Python 3.10+.

```bash
python -m venv .venv
# Windows: .venv\\Scripts\\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --reload
```

Open http://127.0.0.1:8000/docs for interactive API testing.

## Endpoints
- `GET /health` — backend status
- `POST /api/readings` — receive a microcontroller sensor payload
- `GET /api/readings/latest` — latest reading for a device
- `GET /api/readings` — historical readings
- `POST /api/demo-reading` — insert sample data without hardware
- `POST /api/commands` — log a proposed pump/valve command
- `GET /api/commands` — view command history

Example `POST /api/readings` JSON:
```json
{
  "device_id": "chip-001",
  "temperature_c": 37.0,
  "ph": 7.2,
  "dissolved_oxygen_mg_l": 5.5,
  "flow_rate_ml_min": 1.2,
  "notes": "test reading"
}
```

## Important
This is a prototype backend aligned to the presentation's sensor -> Python/AI
analysis -> decision -> fluid-control workflow. The PPT does not specify exact
sensor models or a microcontroller protocol, so the field names are a proposed
starter schema and should be adapted to your actual hardware.

The current analyzer is transparent rule-based demo logic, not a trained AI model.
Its thresholds are illustrative only, NOT validated tissue-culture setpoints.
The command endpoint only logs suggestions; it does not operate pumps or valves.
Real hardware control needs device-specific drivers, calibration, fail-safe limits,
emergency stop, hardware interlocks and supervised lab validation. Restrict CORS
and add authentication before deployment.
