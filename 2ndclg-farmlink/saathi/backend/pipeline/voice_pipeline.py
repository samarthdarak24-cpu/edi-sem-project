import asyncio
from typing import Optional

from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.worker import PipelineParams, PipelineWorker
from pipecat.workers.runner import WorkerRunner
from pipecat.services.sarvam.stt import SarvamSTTService
from pipecat.services.sarvam.tts import SarvamTTSService
from pipecat.services.sarvam.llm import SarvamLLMService
from pipecat.audio.vad.silero import SileroVADAnalyzer
from pipecat.audio.vad.vad_analyzer import VADParams
from pipecat.frames.frames import LLMRunFrame, TTSSpeakFrame
from pipecat.processors.aggregators.llm_response_universal import LLMContextAggregatorPair, LLMUserAggregatorParams
from pipecat.processors.aggregators.llm_context import LLMContext

from ..config import settings
from ..services.logging import logger
from ..services.session import session_manager
from ..prompts import get_system_prompt, build_context_messages
from ..tools import TOOLS


class VoicePipeline:
    def __init__(self, transport, session_id: str):
        self.transport = transport
        self.session_id = session_id
        self.session = session_manager.get(session_id)
        self._worker: Optional[PipelineWorker] = None
        self._runner: Optional[WorkerRunner] = None

    def _build_stt(self):
        if settings.stt_service != "sarvam":
            raise ValueError(f"Unsupported STT service: {settings.stt_service}")
        return SarvamSTTService(
            api_key=settings.sarvam_api_key,
            settings=SarvamSTTService.Settings(
                model=settings.stt_model,
                # Use Pipecat's Silero VAD (configured on the user aggregator) for
                # utterance boundaries instead of Sarvam's server-side VAD. With
                # vad_signals=True + high_vad_sensitivity=True, Sarvam ends the turn
                # on the very first sound (the "1-second click" cutoff) and conflicts
                # with the Silero VAD. vad_signals=False makes the STT just
                # transcribe the audio between Silero's start/stop frames.
                vad_signals=False,
            ),
        )

    def _build_tts(self):
        if settings.tts_service != "sarvam":
            raise ValueError(f"Unsupported TTS service: {settings.tts_service}")
        return SarvamTTSService(
            api_key=settings.sarvam_api_key,
            settings=SarvamTTSService.Settings(
                model=settings.tts_model,
                voice=settings.tts_voice,
                enable_preprocessing=True,
            ),
        )

    def _build_llm(self):
        role = self.session.role if self.session else None
        system_content = get_system_prompt(role)
        messages = [{"role": "system", "content": system_content}]
        messages.extend(build_context_messages(self.session_id))
        context = LLMContext(messages=messages, tools=TOOLS)
        aggregators = LLMContextAggregatorPair(
            context,
            user_params=LLMUserAggregatorParams(
                vad_analyzer=SileroVADAnalyzer(
                    params=VADParams(
                        # More forgiving than defaults so normal/hesitant speech isn't
                        # cut short. stop_secs raised so brief pauses between words/phrases
                        # don't end the utterance; confidence/min_volume lowered so soft
                        # Indian-language speech isn't dropped as silence.
                        confidence=0.5,
                        start_secs=0.2,
                        stop_secs=0.8,
                        min_volume=0.3,
                    )
                ),
            ),
        )

        if settings.llm_service == "gemini":
            # Lazy import so the Sarvam path never depends on the google-genai SDK.
            try:
                from pipecat.services.google.llm import GoogleLLMService
            except ImportError as e:
                raise RuntimeError(
                    "LLM_SERVICE=gemini requires the 'google-genai' package. "
                    "Install it with: .venv/Scripts/python.exe -m pip install google-genai"
                ) from e
            if not settings.gemini_api_key:
                raise RuntimeError(
                    "LLM_SERVICE=gemini requires GEMINI_API_KEY in saathi/backend/.env"
                )
            llm = GoogleLLMService(
                api_key=settings.gemini_api_key,
                settings=GoogleLLMService.Settings(model=settings.gemini_model),
            )
        elif settings.llm_service == "sarvam":
            llm = SarvamLLMService(
                api_key=settings.sarvam_api_key,
                settings=SarvamLLMService.Settings(
                    model=settings.llm_model,
                ),
            )
        else:
            raise ValueError(f"Unsupported LLM service: {settings.llm_service}")

        @llm.event_handler("on_function_calls_started")
        async def on_function_calls_started(service, function_calls):
            try:
                await self.transport.output().push_frame(TTSSpeakFrame("Ek minute, check karta hoon."))
            except Exception:
                pass

        return llm, aggregators, context

    def build(self) -> Pipeline:
        stt = self._build_stt()
        tts = self._build_tts()
        llm, aggregators, context = self._build_llm()

        pipeline = Pipeline(
            [
                self.transport.input(),
                stt,
                aggregators.user(),
                llm,
                tts,
                self.transport.output(),
                aggregators.assistant(),
            ]
        )
        self._context = context
        return pipeline

    async def run(self):
        pipeline = self.build()
        self._worker = PipelineWorker(
            pipeline,
            name=f"saathi-{self.session_id}",
            params=PipelineParams(
                enable_metrics=True,
                enable_usage_metrics=True,
            ),
        )
        self._runner = WorkerRunner(handle_sigint=False)

        @self.transport.event_handler("on_client_disconnected")
        async def on_disconnected(transport, client):
            logger.info(f"Client disconnected: {self.session_id}")
            await self.cancel()

        try:
            await self._runner.add_workers(self._worker)
            if settings.greeting_enabled:
                await self.transport.output().push_frame(TTSSpeakFrame(
                    "Namaste! Main Farmilink Saathi hoon. Aap Hindi, Marathi ya English mein baat kar sakte hain."
                ))
            await self._runner.run()
        except asyncio.CancelledError:
            logger.info(f"Pipeline cancelled for session {self.session_id}")
        except Exception as e:
            logger.error(f"Pipeline error: {e}")

    async def cancel(self):
        if self._runner:
            await self._runner.cancel()
        if self._worker:
            await self._worker.cancel()


