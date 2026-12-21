@echo off
chcp 65001 >nul

echo Starting Backend (FastAPI on port 8000)...
start "Backend - FastAPI" cmd /k "cd /d "%~dp0" && "%~dp0app\.venv\Scripts\python.exe" -m uvicorn app.main:app --reload --port 8000"

echo Starting Frontend (Vite dev server)...
start "Frontend - Vite" cmd /k "cd /d "%~dp0web" && pnpm dev"
