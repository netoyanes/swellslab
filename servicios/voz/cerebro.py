"""Lo único que este servicio sabe hacer además de oír y hablar: preguntarle a `agentes` qué decir.

Aquí no hay guion, ni modelo, ni base de datos, ni llaves de WhatsApp. Entra texto (lo que dijo la persona) y sale texto
(lo que el guion aprobado dice que se conteste). Si `agentes` no contesta, no se improvisa nada: se cuelga.
"""
import json
import urllib.request


class Cerebro:
    def __init__(self, url: str, secreto: str, espera: float = 6.0):
        if not url or len(secreto) < 16:
            raise ValueError("faltan AGENTES_URL o VOZ_SECRETO")
        self._url, self._secreto, self._espera = url.rstrip("/"), secreto, espera

    def _pedir(self, ruta: str, cuerpo: dict) -> dict:
        r = urllib.request.Request(self._url + ruta, data=json.dumps(cuerpo).encode(), method="POST",
                                   headers={"content-type": "application/json", "authorization": f"Bearer {self._secreto}"})
        with urllib.request.urlopen(r, timeout=self._espera) as resp:
            return json.loads(resp.read() or b"{}")

    def turno(self, llamada: str, texto: str = "", inicio: bool = False) -> tuple[list[str], bool]:
        """Regresa (qué decir, si hay que colgar). Ante cualquier falla: nada que decir y colgar."""
        try:
            j = self._pedir("/voz/turno", {"llamada": llamada, "texto": texto[:600], "inicio": inicio})
            decir = [str(t) for t in j.get("decir", []) if isinstance(t, str) and t.strip()]
            return decir, bool(j.get("colgar")) or (inicio and not decir)
        except Exception:
            return [], True

    def fin(self, llamada: str, motivo: str = "terminó") -> bool:
        try:
            self._pedir("/voz/fin", {"llamada": llamada, "motivo": motivo})
            return True
        except Exception:
            return False
