@echo off
echo Checking Python installations...
where python
where python3 2>nul

echo.
echo Trying venv Python first...
if exist "C:\Users\Momok\Desktop\marketing-as-art\.venv\Scripts\python.exe" (
    echo Using venv Python
    "C:\Users\Momok\Desktop\marketing-as-art\.venv\Scripts\python.exe" -m pip install python-docx -q
    "C:\Users\Momok\Desktop\marketing-as-art\.venv\Scripts\python.exe" "C:\Users\Momok\Desktop\marketing-as-art\make_template.py"
) else (
    echo No venv found, trying system Python with pip install
    python -m pip install python-docx -q 2>nul
    python "C:\Users\Momok\Desktop\marketing-as-art\make_template.py"
)
echo Exit code: %errorlevel%
