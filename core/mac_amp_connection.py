"""Read-only connection to the independently launched MAC-AMP service.

No native job submission, prompt forwarding, process launch or result fetching.
The token is supplied by the local operator, never by browser requests.
"""
from dataclasses import dataclass, field
from http.client import HTTPConnection, HTTPException
import json


@dataclass(frozen=True)
class MacAmpConnection:
    port: int = 8766
    token: str = field(default="", repr=False)

    def __post_init__(self):
        if type(self.port) is not int or not 1024 <= self.port <= 65535:
            raise ValueError("Invalid MAC-AMP port")
        if self.token and (len(self.token) > 512 or not self.token.isascii()
                           or not all(c.isalnum() or c in "_-" for c in self.token)):
            raise ValueError("Invalid MAC-AMP access token")

    def status(self):
        result = {"algorithm_id": "mac_amp", "port": self.port,
                  "status": "not_configured", "native_ready": None,
                  "preview": None, "missing_count": None,
                  "execution_enabled": False}
        if not self.token:
            return result
        conn = HTTPConnection("127.0.0.1", self.port, timeout=3)
        try:
            conn.request("GET", "/api/info", headers={
                "Authorization": "Bearer " + self.token,
                "Accept": "application/json", "Connection": "close"})
            response = conn.getresponse()
            if response.status in (401, 403):
                result["status"] = "unauthorized"
                return result
            if response.status != 200 or response.getheader("Content-Type", "").split(";", 1)[0].strip().lower() != "application/json":
                result["status"] = "unexpected_response"
                return result
            raw = response.read(65537)
            if len(raw) > 65536:
                raise ValueError("Response too large")
            body = json.loads(raw)
            if not isinstance(body, dict):
                raise ValueError("Invalid response")
            readiness = body.get("readiness")
            preview = body.get("preview")
            if (type(preview) is not bool or not isinstance(readiness, dict)
                or type(readiness.get("ready")) is not bool
                or not isinstance(readiness.get("missing"), list)
                or not all(isinstance(x, str) for x in readiness["missing"])):
                raise ValueError("Invalid readiness response")
            # Do not relay raw native messages, paths, tokens, prompts, or results.
            result.update(status="connected", preview=preview,
                          native_ready=readiness["ready"] and not preview and not readiness["missing"],
                          missing_count=len(readiness["missing"]))
        except (OSError, HTTPException):
            result["status"] = "unreachable"
        except (ValueError, TypeError):
            result["status"] = "unexpected_response"
        finally:
            conn.close()
        return result
