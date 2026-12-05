FROM python:3.12-slim
WORKDIR /app
COPY pyproject.toml poetry.lock* /app/
RUN python -m pip install --upgrade pip && pip install poetry && poetry config virtualenvs.create false && poetry install --only main --no-root --no-interaction --no-ansi
COPY . /app
ENV SEMANTIC_MAPPING_DATA_DIR=/data
VOLUME ["/data"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8002"]
