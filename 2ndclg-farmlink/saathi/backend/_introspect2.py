import dataclasses, inspect
import sys
sys.path.insert(0, r"C:\Users\darak\Downloads\farmlink\saathi\backend")

def field_info(s):
    return [(f.name, str(f.type), str(f.default)) for f in dataclasses.fields(s)]

out = []
try:
    from pipecat.services.sarvam.stt import SarvamSTTService as S
    out.append("SarvamSTT Settings: " + str(field_info(S.Settings)))
    out.append("SarvamSTT __init__: " + str(inspect.signature(S.__init__)))
except Exception as e:
    out.append("STT ERR: " + repr(e))

try:
    from pipecat.services.sarvam.tts import SarvamTTSService as T
    import pydantic
    if hasattr(T, "InputParams"):
        ip = T.InputParams
        out.append("TTS InputParams fields: " + str(list(getattr(ip, "model_fields", {}).keys())))
    out.append("TTS model resolver: " + str([n for n in dir(T) if "model" in n.lower() or "voice" in n.lower() or "speaker" in n.lower()]))
except Exception as e:
    out.append("TTS ERR: " + repr(e))

try:
    from pipecat.transports.websocket.fastapi import FastAPIWebsocketParams, FastAPIWebsocketTransport
    out.append("FASTAPI PARAMS fields: " + str(list(FastAPIWebsocketParams.model_fields.keys())))
    out.append("FASTAPI __init__: " + str(inspect.signature(FastAPIWebsocketTransport.__init__)))
except Exception as e:
    out.append("FASTAPI ERR: " + repr(e))

try:
    import pipecat.frames.frames as F
    names = [n for n in dir(F) if ("Frame" in n and not n.startswith('_'))]
    out.append("FRAMES: " + str(names))
except Exception as e:
    out.append("FRAMES ERR: " + repr(e))

try:
    from pipecat.processors.frame_processor import FrameProcessor
    out.append("FrameProcessor sig: " + str(inspect.signature(FrameProcessor.__init__)))
except Exception as e:
    out.append("FP ERR: " + repr(e))

try:
    from pipecat.adapters.schemas.direct_function import DirectFunction
    out.append("DF sig: " + str(inspect.signature(DirectFunction.__init__)))
except Exception as e:
    out.append("DF ERR: " + repr(e))

try:
    from pipecat.audio.vad.silero import SileroVADAnalyzer
    out.append("Silero __init__: " + str(inspect.signature(SileroVADAnalyzer.__init__)))
except Exception as e:
    out.append("SILERO ERR: " + repr(e))

open(r"C:\Users\darak\Downloads\farmlink\saathi\backend\introspect2.txt", "w", encoding="utf-8").write("\n".join(out))
print("DONE")