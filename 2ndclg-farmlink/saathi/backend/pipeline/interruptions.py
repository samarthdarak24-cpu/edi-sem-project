from ..services.logging import logger


def configure_vad(stt_service):
    # Barge-in / interruption is now driven by the Silero VAD configured on the
    # user aggregator (LLMContextAggregatorPair) in voice_pipeline.py, NOT by
    # Sarvam's server-side VAD. Enabling vad_signals=True + high_vad_sensitivity=True
    # here previously caused the turn to end on the first sound (the "1-second
    # click" cutoff). Keep Sarvam's VAD OFF so it just transcribes the audio
    # between Silero's start/stop frames.
    try:
        stt_service.update_settings(
            vad_signals=False,
        )
        logger.info("VAD left disabled on Sarvam STT (Silero VAD drives utterance boundaries)")
    except Exception as e:
        logger.warning(f"Could not configure VAD: {e}")


def handle_interruption(pipeline):
    try:
        pipeline.stop_tts()
        logger.info("TTS interrupted")
    except Exception as e:
        logger.warning(f"Interruption failed: {e}")


