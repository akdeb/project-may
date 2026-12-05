# Sprout server on Railway (or any container host). Railway sets PORT.
# Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GEMINI_API_KEY, OPENAI_API_KEY, HF_TOKEN (see .env.example).
FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim
WORKDIR /app
ENV PYTHONUNBUFFERED=1 UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev
COPY . .
EXPOSE 8020
# Long ping timeout: a board playing a long reply reads its socket at playback speed (see elato-pyserver).
CMD ["sh", "-c", "uv run --no-dev uvicorn main:app --host 0.0.0.0 --port ${PORT:-8020} --ws-ping-interval 20 --ws-ping-timeout 120"]
