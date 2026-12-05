FROM python:3.12-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
COPY data ./data
ENV DATABASE_URL=sqlite:////app/wms-data/wms.db
ENV DATA_DIR=/app/data
RUN mkdir -p /app/wms-data
EXPOSE 8000
CMD ["sh", "-c", "python -m app.startup && uvicorn app.main:app --host 0.0.0.0 --port 8000"]
