FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY src ./src
RUN useradd -r -u 10001 portal && mkdir -p /data && chown -R portal:portal /data /app
USER portal
ENV PYTHONPATH=/app/src PORTAL_BIND_HOST=0.0.0.0 PORTAL_PORT=8080 PORTAL_DB_PATH=/data/portal.sqlite3
EXPOSE 8080
CMD ["uvicorn", "portal_service.http.app:create_app", "--factory", "--host", "0.0.0.0", "--port", "8080"]
