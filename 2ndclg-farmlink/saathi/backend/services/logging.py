import loguru

logger = loguru.logger
logger.add(
    "saathi.log",
    rotation="10 MB",
    retention="7 days",
    encoding="utf-8",
    level="INFO",
)
