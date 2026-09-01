#!/usr/bin/env bash
set -e

echo "=== Pulling Ollama llama3.2:3b model inside Docker container ==="
docker exec -it smart_contest_ollama ollama pull llama3.2:3b
echo "=== Model pulled successfully! ==="
