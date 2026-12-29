"""Pruebas sin credenciales ni audio: `python -m unittest prueba` dentro de servicios/voz."""
import asyncio
import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer

from cerebro import Cerebro
from turnos import Turnos

SECRETO = "secreto-de-voz-para-pruebas"


class Falso(BaseHTTPRequestHandler):
    vistos: list = []
    respuesta: dict = {}
    estado = 200

    def do_POST(self):
        cuerpo = json.loads(self.rfile.read(int(self.headers["content-length"])))
        Falso.vistos.append((self.path, self.headers.get("authorization"), cuerpo))
        self.send_response(Falso.estado)
        self.end_headers()
        self.wfile.write(json.dumps(Falso.respuesta).encode())

    def log_message(self, *a):
        pass


class CerebroPrueba(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = HTTPServer(("127.0.0.1", 0), Falso)
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.url = f"http://127.0.0.1:{cls.srv.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()

    def setUp(self):
        Falso.vistos, Falso.estado = [], 200

    def test_turno_manda_el_secreto_y_regresa_el_guion(self):
        Falso.respuesta = {"decir": ["Hola.", "", 5, "¿Para qué fechas?"], "colgar": False}
        decir, colgar = Cerebro(self.url, SECRETO).turno("c1", "quiero reservar")
        self.assertEqual((decir, colgar), (["Hola.", "¿Para qué fechas?"], False))
        ruta, auth, cuerpo = Falso.vistos[0]
        self.assertEqual((ruta, auth, cuerpo), ("/voz/turno", f"Bearer {SECRETO}", {"llamada": "c1", "texto": "quiero reservar", "inicio": False}))

    def test_si_agentes_falla_no_se_dice_nada_y_se_cuelga(self):
        Falso.estado = 500
        self.assertEqual(Cerebro(self.url, SECRETO).turno("c1", "hola"), ([], True))
        self.assertEqual(Cerebro("http://127.0.0.1:1", SECRETO, espera=0.5).turno("c1", "hola"), ([], True))
        self.assertFalse(Cerebro("http://127.0.0.1:1", SECRETO, espera=0.5).fin("c1"))

    def test_saludo_vacio_cuelga_y_secreto_debil_no_vale(self):
        Falso.respuesta = {"decir": [], "colgar": False}
        self.assertEqual(Cerebro(self.url, SECRETO).turno("c1", inicio=True), ([], True))
        with self.assertRaises(ValueError):
            Cerebro(self.url, "corto")


class CerebroFalso:
    def __init__(self, respuestas):
        self.respuestas, self.turnos, self.fines = list(respuestas), [], []

    def turno(self, llamada, texto="", inicio=False):
        self.turnos.append((texto, inicio))
        return self.respuestas.pop(0) if self.respuestas else ([], True)

    def fin(self, llamada, motivo="terminó"):
        self.fines.append(motivo)
        return True


class TurnosPrueba(unittest.IsolatedAsyncioTestCase):
    def armar(self, respuestas, **o):
        self.dicho, self.colgado = [], []
        self.c = CerebroFalso(respuestas)

        async def decir(t):
            self.dicho.append(t)

        async def colgar(m):
            self.colgado.append(m)

        return Turnos("c1", self.c, decir, colgar, pausa=0.05, **o)

    async def test_saluda_junta_lo_que_oye_y_cuelga_al_terminar_de_hablar(self):
        t = self.armar([(["Saludo."], False), (["¿Cuántas personas?"], False), (["Listo."], True)])
        await t.empezar()
        self.assertEqual((self.dicho, self.c.turnos), (["Saludo."], [("", True)]))
        t.oyo("quiero reservar"); t.oyo("del 14 al 16")
        await asyncio.sleep(0.15)
        self.assertEqual(self.c.turnos[-1], ("quiero reservar del 14 al 16", False))
        # Lo que se oye mientras el asistente habla no se pierde: se manda cuando termina.
        t.asistente_habla(True); t.oyo("somos dos")
        await asyncio.sleep(0.15)
        self.assertEqual(len(self.c.turnos), 2)
        t.asistente_habla(False)
        await asyncio.sleep(0.15)
        self.assertEqual((self.c.turnos[-1], self.dicho[-1], self.colgado), (("somos dos", False), "Listo.", []))
        t.asistente_habla(True); t.asistente_habla(False)
        await asyncio.sleep(0.05)
        self.assertEqual((self.colgado, self.c.fines), (["terminó"], ["terminó"]))
        t.oyo("¿bueno?")
        await asyncio.sleep(0.15)
        self.assertEqual(len(self.c.turnos), 3, "después de colgar no se pregunta nada")

    async def test_un_saludo_suelto_espera_el_resto_de_la_frase(self):
        t = self.armar([(["Saludo."], False), (["¿Para qué fechas?"], False), (["¿En qué te ayudo?"], False)])
        await t.empezar()
        t.oyo("Hola.")
        await asyncio.sleep(0.07)
        self.assertEqual(len(self.c.turnos), 1)
        for _ in range(4):   # sigue a media frase: no se le interrumpe, tarde lo que tarde
            await asyncio.sleep(0.05)
            t.sigue_hablando()
        self.assertEqual(len(self.c.turnos), 1)
        t.oyo("Quiero reservar.")
        await asyncio.sleep(0.12)
        self.assertEqual(self.c.turnos[-1], ("Hola. Quiero reservar.", False))
        t.oyo("Buenas tardes")
        await asyncio.sleep(0.25)
        self.assertEqual(self.c.turnos[-1], ("Buenas tardes", False), "si solo saluda, también se le contesta")

    async def test_sin_saludo_aprobado_cuelga_sin_decir_nada(self):
        t = self.armar([([], True)])
        await t.empezar()
        self.assertEqual((self.dicho, self.colgado, self.c.fines), ([], ["sin_texto"], ["sin_texto"]))

    async def test_tope_de_tiempo_y_colgar_dos_veces(self):
        t = self.armar([(["Saludo."], False)], max_segundos=0.1)
        await t.empezar()
        await asyncio.sleep(0.2)
        await t.terminar("colgó")
        self.assertEqual((self.colgado, self.c.fines), (["tiempo"], ["tiempo"]))


if __name__ == "__main__":
    unittest.main()
