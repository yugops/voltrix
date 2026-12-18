"""
VOLTRIX Application Server Launcher.
Starts the FastAPI decision support server and serves the dashboard on http://localhost:8000.
"""

import os
import sys

# Ensure parent venv site-packages are accessible
venv_site = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".venv", "Lib", "site-packages"))
if os.path.exists(venv_site) and venv_site not in sys.path:
    sys.path.insert(0, venv_site)

from dotenv import load_dotenv
import uvicorn

load_dotenv()

if __name__ == "__main__":
    host = os.getenv("HOST", "0.0.0.0")
    port = int(os.getenv("PORT", 8000))
    print("=" * 60)
    print("[VOLTRIX] Starting VOLTRIX Decision Support System Server")
    print(f"   Dashboard: http://localhost:{port}")
    print(f"   API Docs:  http://localhost:{port}/docs")
    print("=" * 60)
    uvicorn.run("backend.main:app", host=host, port=port, reload=False)

