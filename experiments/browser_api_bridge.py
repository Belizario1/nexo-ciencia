"""Serve actual local FastAPI responses to the isolated browser test over stdio.

The bridge deliberately does not open a socket. Each GET is executed through TestClient
against the original application and its real catalogue. The derived database is temporary.
"""
import json
import os
from pathlib import Path
import sys
import tempfile

from fastapi.testclient import TestClient
from apps.api.app.main import app

with tempfile.TemporaryDirectory(prefix="nexo-browser-") as folder:
    os.environ["NEXO_DATABASE"] = str(Path(folder) / "catalog.sqlite3")
    with TestClient(app) as client:
        for line in sys.stdin:
            request = {}
            try:
                request = json.loads(line)
                path = request["path"]
                if not isinstance(path,str) or not path.startswith("/api/"):
                    raise ValueError("Only catalogue API GET paths are accepted")
                response = client.get(path)
                result = {"id": request["id"], "status":response.status_code,
                          "body":response.text,"type":response.headers.get("content-type","application/json")}
            except Exception as error:
                result = {"id":request.get("id"),"status":500,"body":json.dumps({"detail":str(error)}),"type":"application/json"}
            print(json.dumps(result,ensure_ascii=False),flush=True)

