#!/bin/bash

# Proctoring AI - Start All Services Script
# Why separate terminal tabs instead of auto-opening?
# 1. More reliable across different macOS/Terminal versions
# 2. Each service needs to run continuously (can't return to prompt)
# 3. Clear visibility of each service's logs for debugging
# 4. User can easily stop individual services if needed
# 5. No complex osascript dependencies that might fail

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

PROJECT_ROOT="/Users/shreyasjain/Desktop/WebDev/major-project/oa_proctoring_complete"
BACKEND_DIR="$PROJECT_ROOT/majorProject/Backend/smartContest"
FRONTEND_DIR="$PROJECT_ROOT/majorProject/Frontend"

echo -e "${BLUE}========================================${NC}"
echo -e "${BLUE}Proctoring AI - Starting All Services${NC}"
echo -e "${BLUE}========================================${NC}"
echo ""

# Function to check if service is already running
check_port() {
    local port=$1
    local service=$2
    
    if timeout 2 bash -c "echo >/dev/tcp/127.0.0.1/$port" 2>/dev/null; then
        echo -e "${GREEN}✓${NC} $service already running on port $port"
        return 0
    fi
    return 1
}

echo -e "${BLUE}Checking for already-running services...${NC}"
echo ""

check_port 3306 "MySQL" || echo -e "${YELLOW}○${NC} MySQL (should already be running)"
check_port 8000 "Python (Uvicorn)" || echo -e "${YELLOW}○${NC} Python (Uvicorn) not running yet"
check_port 8080 "Spring Boot" || echo -e "${YELLOW}○${NC} Spring Boot not running yet"
check_port 3000 "React (Vite)" || echo -e "${YELLOW}○${NC} React (Vite) not running yet"

echo ""
echo -e "${BLUE}========================================${NC}"
echo -e "${BLUE}Start Services in Separate Terminal Tabs${NC}"
echo -e "${BLUE}========================================${NC}"
echo ""

echo -e "${YELLOW}Copy and paste each command in a separate terminal tab:${NC}"
echo ""

echo -e "${GREEN}📌 Terminal Tab 1 - Python Service (Port 8000)${NC}"
echo -e "${BLUE}cd '$PROJECT_ROOT' && source .venv/bin/activate && uvicorn app.main:app --port 8000${NC}"
echo ""

echo -e "${GREEN}📌 Terminal Tab 2 - Spring Boot Backend (Port 8080)${NC}"
echo -e "${BLUE}cd '$BACKEND_DIR' && mvn spring-boot:run${NC}"
echo ""

echo -e "${GREEN}📌 Terminal Tab 3 - React Frontend (Port 3000)${NC}"
echo -e "${BLUE}cd '$FRONTEND_DIR' && npm run dev${NC}"
echo ""

echo -e "${BLUE}========================================${NC}"
echo "After starting all services, verify with:"
echo -e "  ${BLUE}./verify_proctoring_ai.sh${NC}"
echo ""
echo "Then access the admin dashboard at:"
echo -e "  ${GREEN}http://localhost:3000/${NC}"
echo ""
echo "To stop all services later, run:"
echo -e "  ${BLUE}./stop_all_services.sh${NC}"
echo -e "${BLUE}========================================${NC}"
echo ""

