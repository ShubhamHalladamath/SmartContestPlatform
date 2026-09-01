# SmartContest Proctoring Start Guide

```bash
CREATE DATABASE IF NOT EXISTS smart_contest;

CREATE USER IF NOT EXISTS 'smart_contest_user'@'localhost'
IDENTIFIED BY 'NewPassword123';

GRANT ALL PRIVILEGES ON smart_contest.* 
TO 'smart_contest_user'@'localhost';

FLUSH PRIVILEGES;
```
Run each service in its own terminal tab and keep all tabs open.


## 1. Python AI, port 8000

```bash
cd '/Users/shreyasjain/Desktop/WebDev/major-project/oa_proctoring_complete' && source .venv/bin/activate && uvicorn app.main:app --port 8000
```

## 2. Spring Boot API, port 8080

```bash
cd '/Users/shreyasjain/Desktop/WebDev/major-project/oa_proctoring_complete/majorProject/Backend/smartContest' && mvn spring-boot:run
```

## 3. React frontend, port 3000

```bash
cd '/Users/shreyasjain/Desktop/WebDev/major-project/oa_proctoring_complete/majorProject/Frontend' && npm install && npm run dev
```

MySQL must be running with the `smart_contest` database and `smart_contest_user` account configured in Spring Boot.

Open the app at http://localhost:3000/.

## Verify

From the project root:

```bash
./verify_proctoring_ai.sh
```

## Stop

```bash
./stop_all_services.sh
```

For old failed or pending frames, open the admin session and click **Retry incomplete** after all three services are running.
