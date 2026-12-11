from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg2://kisan:change_me@postgres:5432/kisannexus"
    jwt_secret: str = "kisannexus-development-only-key-change-me-32b"
    jwt_expire_min: int = 30
    field_encryption_key: str = ""
    redis_url: str = "redis://redis:6379/0"
    ml_service_url: str = "http://ml-service:8001"
    ml_internal_token: str = ""
    data_gov_in_api_key: str = ""
    cors_origins: str = "http://localhost:8080,http://localhost:5173,http://localhost:5174"
    iot_ingest_token: str = "change_me"
    mqtt_host: str = ""
    mqtt_port: int = 8883
    mqtt_user: str = ""
    mqtt_password: str = ""
    mqtt_tls_ca: str = ""
    mongo_url: str = "mongodb://mongo:27017"
    mongo_db: str = "kisannexus"
    # Object storage (D-04). Uploads use the internal endpoint; presigned
    # download URLs use the public endpoint so the browser can reach MinIO.
    s3_endpoint: str = "http://minio:9000"
    s3_public_endpoint: str = "http://localhost:9000"
    s3_bucket: str = "kisannexus"
    s3_access_key: str = "minioadmin"
    s3_secret_key: str = "minioadmin"
    s3_region: str = "us-east-1"
    backend_api_url: str = "http://backend:8000"
    jobs_log_path: str = ""

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
