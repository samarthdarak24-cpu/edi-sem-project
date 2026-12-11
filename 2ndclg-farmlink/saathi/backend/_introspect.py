import dataclasses, inspect, importlib.util
import sys
sys.path.insert(0, r"C:\Users\darak\Downloads\farmlink\saathi\backend")

def field_info(s):
    return [(f.name, getattr(f.type, "__name__", str(f.type)), f.default) for f in dataclasses.fields(s)]

out = []
try:
    from pipecat.services.sarvam import stt
    out.append("STT classes: " + str([n for n in dir(stt) if "Sarvam" in n]))
    from pipecat.services.sarvam.stt import SarvamRealtimeSTTService as R, SarvamSTTService as S
    out.append("Realtime Settings: " + str(field_info(R.Settings)))
    out.append("Realtime __init__: " + str(inspect.signature(R.__init__)))
    out.append("SarvamSTT Settings: " + str(field_info(S.Settings)))
    out.append("SarvamSTT __init__: " + str(inspect.signature(S.__init__)))
except Exception as e:
    out.append("STT ERR: " + repr(e))

try:
    from pipecat.services.sarvam.tts import SarvamTTSService as T
    out.append("TTS Settings: " + str(field_info(T.Settings)))
    out.append("TTS __init__: " + str(inspect.signature(T.__init__)))
except Exception as e:
    out.append("TTS ERR: " + repr(e))

try:
    from pipecat.services.sarvam.llm import SarvamLLMService as L
    out.append("LLM __init__: " + str(inspect.signature(L.__init__)))
    out.append("LLM models: " + str(getattr(L, "_SUPPORTED_MODELS", "n/a")))
except Exception as e:
    out.append("LLM ERR: " + repr(e))

try:
    from pipecat.transports.websocket.fastapi import FastAPIWebsocketTransport, FastAPIWebsocketParams
    out.append("FASTAPI PARAMS: " + str(field_info(FastAPIWebsocketParams)))
    out.append("FASTAPI __init__: " + str(inspect.signature(FastAPIWebsocketTransport.__init__)))
except Exception as e:
    out.append("FASTAPI ERR: " + repr(e))

try:
    from pipecat.serializers.protobuf import ProtobufFrameSerializer
    out.append("Protobuf OK")
except Exception as e:
    out.append("PROTOBUF ERR: " + repr(e))

try:
    from pipecat.processors.aggregators.llm_response_universal import LLMContextAggregatorPair, LLMUserAggregatorParams
    from pipecat.processors.aggregators.llm_context import LLMContext
    from pipecat.turns.user_turn_strategies import ExternalUserTurnStrategies
    out.append("aggregators + ExternalUserTurnStrategies OK")
except Exception as e:
    out.append("AGG ERR: " + repr(e))

try:
    from pipecat.pipeline.worker import PipelineWorker, PipelineParams
    from pipecat.workers.runner import WorkerRunner
    from pipecat.runner.types import RunnerArguments
    out.append("worker/runner OK")
except Exception as e:
    out.append("WRK ERR: " + repr(e))

try:
    from pipecat.adapters.schemas.function_schema import FunctionSchema
    from pipecat.adapters.schemas.tools_schema import ToolsSchema
    from pipecat.adapters.schemas.direct_function import DirectFunction
    out.append("dir(DirectFunction): " + str([n for n in dir(DirectFunction) if not n.startswith('_')]))
    out.append("FunctionSchema sig: " + str(inspect.signature(FunctionSchema.__init__)))
except Exception as e:
    out.append("TOOLSCHEMA ERR: " + repr(e))

try:
    from pipecat.frames.frames import LLMRunFrame, TranscriptFrame, InterimTranscriptionFrame, \
        UserStartedSpeakingFrame, UserStoppedSpeakingFrame, BotStartedSpeakingFrame, BotStoppedSpeakingFrame, \
        OutputTransportMessageFrame, InputTransportMessageFrame, StartFrame, EndFrame, CancelFrame, \
        TTSStartedFrame, TTSTextFrame, LLMFullResponseEndFrame, FunctionCallInProgressFrame, FunctionCallResultFrame
    out.append("frames OK")
except Exception as e:
    out.append("FRAMES ERR: " + repr(e))

open(r"C:\Users\darak\Downloads\farmlink\saathi\backend\introspect.txt", "w", encoding="utf-8").write("\n".join(out))
print("DONE")