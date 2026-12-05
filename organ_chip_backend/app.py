from datetime import datetime, timezone
from typing import Optional
import json, sqlite3
from pathlib import Path
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

DB = Path(__file__).with_name("organ_chip.db")
app = FastAPI(title="Organ-on-Chip Backend", version="1.0.0",
              description="Prototype sensor monitoring and decision-support API.")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"],
                   allow_headers=["*"])

class SensorReading(BaseModel):
    device_id: str = "chip-001"
    temperature_c: Optional[float] = None
    ph: Optional[float] = None
    dissolved_oxygen_mg_l: Optional[float] = None
    flow_rate_ml_min: Optional[float] = None
    notes: Optional[str] = None

class ActuatorCommand(BaseModel):
    device_id: str = "chip-001"
    actuator: str = Field(description="Example: pump or valve")
    action: str
    value: Optional[float] = None
    reason: str

def connect():
    con = sqlite3.connect(DB)
    con.row_factory = sqlite3.Row
    return con

def initialize():
    with connect() as c:
        c.execute("""CREATE TABLE IF NOT EXISTS readings (
          id INTEGER PRIMARY KEY, timestamp TEXT, device_id TEXT,
          temperature_c REAL, ph REAL, dissolved_oxygen_mg_l REAL,
          flow_rate_ml_min REAL, notes TEXT, status TEXT, analysis TEXT)""")
        c.execute("""CREATE TABLE IF NOT EXISTS commands (
          id INTEGER PRIMARY KEY, timestamp TEXT, device_id TEXT,
          actuator TEXT, action TEXT, value REAL, reason TEXT,
          execution_status TEXT)""")

@app.on_event("startup")
def startup():
    initialize()

def analyze(r):
    alerts, recommendations = [], []
    # Illustrative demo thresholds only; replace with lab-validated settings.
    if r.temperature_c is not None and not 35 <= r.temperature_c <= 38:
        alerts.append("Temperature outside illustrative demo range (35–38 °C).")
        recommendations.append({"actuator":"temperature_controller",
                                "action":"review_temperature"})
    if r.ph is not None and not 6.8 <= r.ph <= 7.6:
        alerts.append("pH outside illustrative demo range (6.8–7.6).")
        recommendations.append({"actuator":"fluid_controller","action":"review_pH"})
    if r.dissolved_oxygen_mg_l is not None and r.dissolved_oxygen_mg_l < 4:
        alerts.append("Dissolved oxygen below illustrative demo threshold (4 mg/L).")
        recommendations.append({"actuator":"pump","action":"review_oxygenation"})
    if r.flow_rate_ml_min is not None and r.flow_rate_ml_min <= 0:
        alerts.append("Flow rate is zero or negative.")
        recommendations.append({"actuator":"pump","action":"check_flow"})
    return {"status":"ALERT" if alerts else "NORMAL", "alerts":alerts,
            "recommendations":recommendations, "mode":"rule_based_demo"}

@app.get("/")
def home():
    return {"message":"Organ-on-Chip backend running","docs":"/docs"}

@app.get("/health")
def health():
    return {"status":"ok","timestamp":datetime.now(timezone.utc).isoformat()}

@app.post("/api/readings")
def add_reading(r: SensorReading):
    ts = datetime.now(timezone.utc).isoformat()
    result = analyze(r)
    with connect() as c:
        cur = c.execute("""INSERT INTO readings
          (timestamp,device_id,temperature_c,ph,dissolved_oxygen_mg_l,
           flow_rate_ml_min,notes,status,analysis) VALUES (?,?,?,?,?,?,?,?,?)""",
          (ts,r.device_id,r.temperature_c,r.ph,r.dissolved_oxygen_mg_l,
           r.flow_rate_ml_min,r.notes,result["status"],json.dumps(result)))
        rid = cur.lastrowid
    return {"id":rid,"timestamp":ts,"reading":r.model_dump(),"analysis":result}

@app.get("/api/readings/latest")
def latest(device_id: str = "chip-001"):
    with connect() as c:
        row = c.execute("SELECT * FROM readings WHERE device_id=? ORDER BY id DESC LIMIT 1",
                        (device_id,)).fetchone()
    if not row:
        return {"reading":None,"message":"No readings received yet"}
    item = dict(row)
    item["analysis"] = json.loads(item["analysis"])
    return item

@app.get("/api/readings")
def history(device_id: str = "chip-001", limit: int = 100):
    limit = max(1,min(limit,1000))
    with connect() as c:
        rows = c.execute("SELECT * FROM readings WHERE device_id=? ORDER BY id DESC LIMIT ?",
                         (device_id,limit)).fetchall()
    out = []
    for row in rows:
        item = dict(row)
        item["analysis"] = json.loads(item["analysis"])
        out.append(item)
    return {"count":len(out),"readings":out}

@app.post("/api/commands")
def log_command(cmd: ActuatorCommand):
    # Logging only: this endpoint does NOT activate physical hardware.
    ts = datetime.now(timezone.utc).isoformat()
    with connect() as c:
        cur = c.execute("""INSERT INTO commands
          (timestamp,device_id,actuator,action,value,reason,execution_status)
          VALUES (?,?,?,?,?,?,?)""",
          (ts,cmd.device_id,cmd.actuator,cmd.action,cmd.value,cmd.reason,
           "LOGGED_NOT_EXECUTED"))
    return {"id":cur.lastrowid,"timestamp":ts,
            "execution_status":"LOGGED_NOT_EXECUTED",
            "message":"Recorded only; no pump or valve was activated."}

@app.get("/api/commands")
def command_history(device_id: str = "chip-001", limit: int = 100):
    limit = max(1,min(limit,1000))
    with connect() as c:
        rows = c.execute("SELECT * FROM commands WHERE device_id=? ORDER BY id DESC LIMIT ?",
                         (device_id,limit)).fetchall()
    return {"count":len(rows),"commands":[dict(x) for x in rows]}

@app.post("/api/demo-reading")
def demo_reading():
    return add_reading(SensorReading(temperature_c=37,ph=7.2,
        dissolved_oxygen_mg_l=5.5,flow_rate_ml_min=1.2,
        notes="Software demo only; not a real sensor measurement."))
