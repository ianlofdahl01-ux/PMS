@echo off
setlocal
cd /d C:\Users\ianlo\OneDrive\Documents\New project
set PERSISTENCE_MODE=postgres
set POSTGRES_URL=postgresql://pharmacy:pharmacy@localhost:5432/pharmacy
set API_PORT=4000
"C:\Program Files\nodejs\node.exe" dist\services\api-gateway\src\index.js
