from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    host: str = "0.0.0.0"
    port: int = 8000
    debug: bool = True
    cors_origins: str = "http://localhost:8000"
    database_url: str = "sqlite:///./data/proctoring.db"

    onnx_providers: str = "CPUExecutionProvider"
    face_match_threshold: float = 0.40

    blink_ear_threshold: float = 0.21
    blink_min_closed_frames: int = 2
    head_turn_yaw_threshold: float = 15.0

    # The phone camera sits at a side angle to the candidate, so a
    # candidate looking straight at the laptop screen already reads as a
    # large yaw offset to it. This threshold needs to be looser than the
    # laptop's and re-tuned to whatever angle the phone is actually
    # propped at.
    phone_head_turn_yaw_threshold: float = 45.0

    enable_face_match: bool = True
    enable_liveness: bool = True
    enable_face_count: bool = True
    enable_device_detection: bool = True
    enable_head_position: bool = True
    enable_voice_monitoring: bool = False
    enable_occupant_count: bool = True
    enable_posture: bool = True
    enable_typing_writing: bool = True
    enable_selfie_check: bool = True

    # Number of phone ticks per selfie-check window (EVERY_MS apart on the
    # client). 12 ticks * 5s = ~60s.
    selfie_window_ticks: int = 12

    mysql_database_url: str = "mysql+pymysql://smart_contest_user:NewPassword123@localhost:3306/smart_contest"
    kafka_bootstrap_servers: str = "localhost:9092"
    kafka_enabled: bool = True
    kafka_consumer_group: str = "proctoring-ai-group"
    ollama_url: str = "http://localhost:11434"
    ollama_model: str = "llama3.2:1b"
    whisper_model_size: str = "base.en"

    max_image_mb: int = 10
    max_audio_mb: int = 10
    api_key: str = ""
    public_api_url: str = "http://localhost:8000"

    model_config = SettingsConfigDict(
        env_file=".env",
        extra="ignore",
        case_sensitive=False,
    )

    @property
    def cors_origin_list(self):
        return [x.strip() for x in self.cors_origins.split(",") if x.strip()]

    @property
    def provider_list(self):
        return [x.strip() for x in self.onnx_providers.split(",") if x.strip()]

@lru_cache
def get_settings():
    return Settings()
