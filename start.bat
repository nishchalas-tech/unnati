@echo off
REM UNNATI - one command to run the whole app locally on Windows.
REM   start.bat        build the frontend if needed, then serve on http://localhost:8000
setlocal
cd /d "%~dp0"
if "%PORT%"=="" set PORT=8000

if not exist "backend\.venv" (
  echo Creating Python virtual environment...
  python -m venv backend\.venv
)
call backend\.venv\Scripts\activate.bat
python -m pip install --quiet --upgrade pip
python -m pip install --quiet -r backend\requirements.txt

if not exist "frontend\dist\index.html" (
  echo Installing frontend dependencies and building the app...
  pushd frontend
  call npm install
  call npm run build
  popd
)

echo.
echo UNNATI is starting on http://localhost:%PORT%
echo   leader 9000000001 / 1234   ^|   member 9000000008 / 1111
echo Press Ctrl+C to stop.
cd backend
python -m uvicorn app.main:app --host 0.0.0.0 --port %PORT%
