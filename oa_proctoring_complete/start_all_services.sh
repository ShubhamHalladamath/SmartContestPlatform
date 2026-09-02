#!/usr/bin/env bash

# ==============================================================================
# Smart Contest & Proctoring AI - Unified Docker Startup Script
# Idempotent: Can be run repeatedly safely. Uses existing images & volumes.
# ==============================================================================

set -e

# Colors
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo -e "${BLUE}======================================================${NC}"
echo -e "${BLUE}🚀 Starting Smart Contest & Proctoring Platform${NC}"
echo -e "${BLUE}======================================================${NC}"
echo ""

# 1. Check if Docker daemon is running
if ! docker info >/dev/null 2>&1; then
    echo -e "${RED}❌ Docker is not running. Please start Docker Desktop and retry.${NC}"
    exit 1
fi

# 2. Start all Docker Compose containers in background
echo -e "${YELLOW}📦 Starting Docker containers (idempotent)...${NC}"
docker compose up -d

# 3. Wait for MySQL to become healthy
echo -e "${YELLOW}⏳ Waiting for MySQL database to be ready...${NC}"
for i in {1..30}; do
    if docker exec smart_contest_mysql mysqladmin ping -h localhost -u smart_contest_user -pNewPassword123 >/dev/null 2>&1; then
        echo -e "${GREEN}✓ MySQL is ready!${NC}"
        break
    fi
    sleep 1
done

# 4. Check & Pull Ollama Model if not present (Preserves existing models)
echo -e "${YELLOW}🧠 Checking Ollama LLM model...${NC}"
OLLAMA_MODEL="llama3.2:1b"
if docker exec smart_contest_ollama ollama list 2>/dev/null | grep -q "$OLLAMA_MODEL"; then
    echo -e "${GREEN}✓ Model '$OLLAMA_MODEL' is already available in Ollama volume.${NC}"
else
    echo -e "${YELLOW}⬇️  Model '$OLLAMA_MODEL' not found in volume. Downloading (one-time setup)...${NC}"
    docker exec smart_contest_ollama ollama pull "$OLLAMA_MODEL"
    echo -e "${GREEN}✓ Model '$OLLAMA_MODEL' downloaded successfully!${NC}"
fi

# 5. Summary & Health Status
echo ""
echo -e "${BLUE}======================================================${NC}"
echo -e "${GREEN}✅ All Services are Running Successfully!${NC}"
echo -e "${BLUE}======================================================${NC}"
echo ""
echo -e "  🌐 ${GREEN}Frontend Application:${NC}  http://localhost:3000"
echo -e "  ⚙️  ${GREEN}Backend Spring API:${NC}    http://localhost:8080"
echo -e "  🤖 ${GREEN}Python AI Service:${NC}     http://localhost:8000"
echo -e "  🦙 ${GREEN}Ollama LLM Server:${NC}     http://localhost:11434"
echo -e "  🗄️  ${GREEN}MySQL Database:${NC}        localhost:3307"
echo -e "  📨 ${GREEN}Kafka Broker:${NC}          localhost:9092"
echo ""
echo -e "${BLUE}Helpful Commands:${NC}"
echo -e "  • View Live Logs:  ${YELLOW}docker compose logs -f${NC}"
echo -e "  • Check Status:    ${YELLOW}docker compose ps${NC}"
echo -e "  • Stop Platform:   ${YELLOW}./stop_all_services.sh${NC}"
echo -e "${BLUE}======================================================${NC}"
echo ""
