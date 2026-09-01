#!/bin/bash
# Proctoring AI Integration - Quick Verification Script
# Run this to verify all components are working

set -e  # Exit on error

echo "=========================================="
echo "Proctoring AI - System Verification"
echo "=========================================="
echo ""

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

check_service() {
    local name=$1
    local port=$2
    local url=$3
    
    echo -n "Checking $name on port $port... "
    
    if timeout 2 bash -c "echo >/dev/tcp/127.0.0.1/$port" 2>/dev/null; then
        echo -e "${GREEN}✓ Running${NC}"
        
        if [ ! -z "$url" ]; then
            echo "  → Try accessing: $url"
        fi
        return 0
    else
        echo -e "${RED}✗ Not responding${NC}"
        return 1
    fi
}

# Check Python Service
echo -e "${BLUE}[1/4] Python Proctoring AI Service${NC}"
check_service "Python (Uvicorn)" 8000 "http://localhost:8000/docs"
python_ok=$?
echo ""

# Check MySQL
echo -e "${BLUE}[2/4] MySQL Database${NC}"
check_service "MySQL" 3306
mysql_ok=$?
echo ""

# Check Spring Boot Backend
echo -e "${BLUE}[3/4] Spring Boot Backend${NC}"
check_service "Spring Boot" 8080 "http://localhost:8080/api/health"
backend_ok=$?
echo ""

# Check React Frontend
echo -e "${BLUE}[4/4] React Frontend (Vite)${NC}"
check_service "React/Vite" 3000 "http://localhost:3000/"
frontend_ok=$?
echo ""

# Summary
echo "=========================================="
echo -e "${BLUE}Verification Summary${NC}"
echo "=========================================="

if [ $python_ok -eq 0 ] && [ $mysql_ok -eq 0 ] && [ $backend_ok -eq 0 ] && [ $frontend_ok -eq 0 ]; then
    echo -e "${GREEN}✓ All systems operational!${NC}"
    echo ""
    echo "Next steps:"
    echo "1. Open http://localhost:3000/ in your browser"
    echo "2. Log in with admin credentials"
    echo "3. Select a contest from the dashboard"
    echo "4. Monitor live proctoring feeds"
    echo "5. Click 'Inspect' on any student to view AI analysis"
    exit 0
else
    echo -e "${YELLOW}⚠ Some services are not running${NC}"
    echo ""
    echo "To start missing services:"
    echo ""
    
    if [ $python_ok -ne 0 ]; then
        echo -e "${YELLOW}Python Service:${NC}"
        echo "  cd /Users/shreyasjain/Desktop/WebDev/major-project/oa_proctoring_complete"
        echo "  source .venv/bin/activate"
        echo "  uvicorn app.main:app --port 8000"
        echo ""
    fi
    
    if [ $mysql_ok -ne 0 ]; then
        echo -e "${YELLOW}MySQL:${NC}"
        echo "  brew services start mysql  # or your MySQL startup command"
        echo ""
    fi
    
    if [ $backend_ok -ne 0 ]; then
        echo -e "${YELLOW}Spring Boot Backend:${NC}"
        echo "  cd /Users/shreyasjain/Desktop/WebDev/major-project/oa_proctoring_complete/majorProject/Backend/smartContest"
        echo "  mvn spring-boot:run"
        echo ""
    fi
    
    if [ $frontend_ok -ne 0 ]; then
        echo -e "${YELLOW}React Frontend:${NC}"
        echo "  cd /Users/shreyasjain/Desktop/WebDev/major-project/oa_proctoring_complete/majorProject/Frontend"
        echo "  npm run dev"
        echo ""
    fi
    
    exit 1
fi
