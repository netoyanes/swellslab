"""El orden de una llamada, sin audio: junta lo que la persona dijo, espera a que termine, pregunta qué decir y lo dice.

No depende de Pipecat para poder probarse sola. `decir` y `colgar` son funciones que pone quien la usa.
"""
import asyncio
import re
from typing import Awaitable, Callable


# Un saludo suelto casi siempre es el principio de una frase: se le da más tiempo antes de contestar.
SALUDO = re.compile(r"^\W*(hola|bueno|buenas?|buen d[ií]a|buenos d[ií]as|buenas (tardes|noches)|oye|disculpe|perd[oó]n|este)([\s,.]+(hola|bueno|buen d[ií]a|buenos d[ií]as|buenas (tardes|noches)))?\W*$", re.I)


class Turnos:
    def __init__(self, llamada: str, cerebro, decir: Callable[[str], Awaitable[None]], colgar: Callable[[str], Awaitable[None]],
                 pausa: float = 0.7, max_segundos: float = 360.0):
        self._llamada, self._cerebro, self._decir, self._colgar = llamada, cerebro, decir, colgar
        self._pausa, self._max = pausa, max_segundos
        self._oido: list[str] = []
        self._habla = False          # el asistente está hablando
        self._ocupado = False        # hay una pregunta en camino al cerebro
        self._por_colgar = False
        self._colgado = False
        self._reloj: asyncio.Task | None = None
        self._limite: asyncio.Task | None = None

    async def empezar(self):
        """La llamada conectó: se dice el saludo. Si no hay saludo aprobado, se cuelga sin decir nada."""
        self._limite = asyncio.create_task(self._tope())
        await self._preguntar("", inicio=True)

    def oyo(self, texto: str):
        """Llegó un tramo de lo que dijo la persona."""
        if self._colgado or self._por_colgar or not texto.strip():
            return
        self._oido.append(texto.strip())
        self._rearmar()

    def sigue_hablando(self):
        """La persona está a media frase: no se le contesta todavía."""
        if self._oido and not self._colgado and not self._por_colgar:
            self._rearmar()

    def asistente_habla(self, habla: bool):
        self._habla = habla
        if habla:
            return
        if self._por_colgar:
            asyncio.create_task(self.terminar("terminó"))
        elif self._oido:
            self._rearmar()

    def _rearmar(self):
        if self._reloj:
            self._reloj.cancel()
        self._reloj = asyncio.create_task(self._esperar())

    async def _esperar(self):
        await asyncio.sleep(self._pausa * (3 if SALUDO.match(" ".join(self._oido)) else 1))
        if self._habla or self._ocupado or self._colgado or not self._oido:
            return   # se vuelve a armar cuando el asistente termine de hablar o llegue más texto
        texto, self._oido = " ".join(self._oido), []
        await self._preguntar(texto)

    async def _preguntar(self, texto: str, inicio: bool = False):
        self._ocupado = True
        try:
            decir, colgar = await asyncio.to_thread(self._cerebro.turno, self._llamada, texto, inicio)
        finally:
            self._ocupado = False
        if self._colgado:
            return
        if colgar:
            self._por_colgar = True
        for t in decir:
            await self._decir(t)
        if colgar and not decir:
            await self.terminar("sin_texto")
        elif colgar:
            # Por si el aviso de «terminó de hablar» no llega: se cuelga de todos modos.
            asyncio.create_task(self._colgar_luego(2.0 + sum(len(t) for t in decir) / 12))
        elif self._oido:
            self._rearmar()

    async def _colgar_luego(self, segundos: float):
        await asyncio.sleep(segundos)
        await self.terminar("terminó")

    async def _tope(self):
        await asyncio.sleep(self._max)
        await self.terminar("tiempo")

    async def terminar(self, motivo: str):
        """Cuelga y avisa a `agentes`. Se puede llamar varias veces."""
        if self._colgado:
            return
        self._colgado = True
        for t in (self._reloj, self._limite):
            if t and t is not asyncio.current_task():
                t.cancel()
        await asyncio.to_thread(self._cerebro.fin, self._llamada, motivo)
        await self._colgar(motivo)
