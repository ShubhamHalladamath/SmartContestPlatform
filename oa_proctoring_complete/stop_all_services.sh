#!/usr/bin/env bash

# ==============================================================================
# Smart Contest & Proctoring AI - Unified Docker Stop Script
# Safely stops all containers while preserving all images, models, and databases.
# ==============================================================================

set -e

# Colors
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo -e "${BLUE}======================================================${NC}"
echo -e "${BLUE}🛑 Stopping Smart Contest & Proctoring Platform${NC}"
echo -e "${BLUE}======================================================${NC}"
echo ""

echo -e "${YELLOW}Stopping Docker containers (preserving images & data volumes)...${NC}"
docker compose stop

echo ""
echo -e "${GREEN}✓ All containers stopped successfully.${NC}"
echo -e "${GREEN}✓ All database records, images, and Ollama LLM models remain safely preserved.${NC}"
echo ""
echo -e "To restart services anytime, run:"
echo -e "  ${BLUE}./start_all_services.sh${NC}"
echo -e "${BLUE}======================================================${NC}"
echo ""
