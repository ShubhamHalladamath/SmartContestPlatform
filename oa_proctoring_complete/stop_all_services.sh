#!/bin/bash

# Proctoring AI - Stop All Services Script
# Why use separate terminals?
# 1. Each service blocks its terminal (runs in foreground)
# 2. Logs are visible in real-time for debugging
# 3. Easy to restart individual services (Cmd+C in that tab, then restart)
# 4. Can monitor each service's health independently
# 5. Clearer error messages if something fails

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo -e "${BLUE}========================================${NC}"
echo -e "${BLUE}Proctoring AI - Stopping All Services${NC}"
echo -e "${BLUE}========================================${NC}"
echo ""

killed_count=0

# Function to kill process by port
kill_by_port() {
    local port=$1
    local service=$2
    
    echo -n "Stopping $service (port $port)... "
    
    # Find process using the port
    local pid=$(lsof -i :$port -sTCP:LISTEN -t 2>/dev/null || true)
    
    if [ -z "$pid" ]; then
        echo -e "${YELLOW}not running${NC}"
        return 0
    fi
    
    # Try to kill gracefully first
    if kill -TERM $pid 2>/dev/null; then
        # Wait up to 5 seconds for graceful shutdown
        for i in {1..5}; do
            if ! kill -0 $pid 2>/dev/null; then
                echo -e "${GREEN}✓ stopped${NC}"
                ((killed_count++))
                return 0
            fi
            sleep 1
        done
        
        # Force kill if it didn't stop gracefully
        if kill -9 $pid 2>/dev/null; then
            echo -e "${GREEN}✓ forced stop${NC}"
            ((killed_count++))
            return 0
        fi
    else
        echo -e "${RED}✗ failed${NC}"
        return 1
    fi
}

# Stop services
kill_by_port 3000 "React Frontend (Vite)"
kill_by_port 8080 "Spring Boot Backend"
kill_by_port 8000 "Python Service (Uvicorn)"

echo ""
echo -e "${BLUE}========================================${NC}"

# Verify all stopped
echo -n "Verifying services stopped... "

all_stopped=true

if timeout 2 bash -c "echo >/dev/tcp/127.0.0.1/3000" 2>/dev/null; then
    echo -e "${RED}React still running${NC}"
    all_stopped=false
fi

if timeout 2 bash -c "echo >/dev/tcp/127.0.0.1/8080" 2>/dev/null; then
    echo -e "${RED}Backend still running${NC}"
    all_stopped=false
fi

if timeout 2 bash -c "echo >/dev/tcp/127.0.0.1/8000" 2>/dev/null; then
    echo -e "${RED}Python still running${NC}"
    all_stopped=false
fi

if [ "$all_stopped" = true ]; then
    echo -e "${GREEN}all stopped${NC}"
    echo ""
    echo -e "${GREEN}========================================${NC}"
    echo -e "${GREEN}✓ All services have been stopped${NC}"
    echo -e "${GREEN}========================================${NC}"
else
    echo -e "${YELLOW}some still running${NC}"
    echo ""
    echo -e "${YELLOW}========================================${NC}"
    echo -e "${YELLOW}⚠ Some services are still running${NC}"
    echo -e "${YELLOW}========================================${NC}"
    echo ""
    echo "If services are stuck, manually kill them:"
    echo ""
    echo "  # Kill by port"
    echo "  lsof -i :3000 -sTCP:LISTEN -t | xargs kill -9  # React"
    echo "  lsof -i :8080 -sTCP:LISTEN -t | xargs kill -9  # Backend"
    echo "  lsof -i :8000 -sTCP:LISTEN -t | xargs kill -9  # Python"
    echo ""
    echo "  # Or press Cmd+C in each terminal tab to stop them"
    echo ""
fi

echo ""
echo "Note: MySQL remains running (stop with: brew services stop mysql)"
echo ""
