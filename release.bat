@echo off
setlocal

where node >nul 2>nul || (
  echo [Loi] Khong tim thay Node.js.
  pause
  exit /b 1
)

where git >nul 2>nul || (
  echo [Loi] Khong tim thay Git.
  pause
  exit /b 1
)

git status --porcelain | findstr . >nul
if not errorlevel 1 (
  echo [Loi] Hay commit hoac luu tat ca thay doi truoc khi phat hanh.
  pause
  exit /b 1
)

for /f "tokens=*" %%b in ('git branch --show-current') do set BRANCH=%%b
if not "%BRANCH%"=="main" (
  echo [Loi] Chi phat hanh tu nhánh main. Nhánh hiện tại: %BRANCH%
  pause
  exit /b 1
)

git fetch origin --tags

echo Dang tang version patch...
call npm version patch --no-git-tag-version
if errorlevel 1 (
  echo [Loi] Khong the tang version.
  pause
  exit /b 1
)

for /f "delims=" %%v in ('node -p "require('./package.json').version"') do set VERSION=%%v
set TAG=v%VERSION%

git rev-parse "refs/tags/%TAG%" >nul 2>nul
if not errorlevel 1 (
  echo [Loi] Tag %TAG% da ton tai.
  pause
  exit /b 1
)

git add package.json package-lock.json
git commit -m "Release %TAG%" -m "Co-authored-by: copilot-swe-agent[bot] <198982749+Copilot@users.noreply.github.com>"
if errorlevel 1 (
  echo [Loi] Khong the tao commit phat hanh.
  pause
  exit /b 1
)

git tag %TAG%
if errorlevel 1 (
  echo [Loi] Khong the tao tag %TAG%.
  pause
  exit /b 1
)

git push origin main %TAG%
if errorlevel 1 (
  echo [Loi] Da tao commit/tag nhung push that bai. Thu lai: git push origin main %TAG%
  pause
  exit /b 1
)

echo.
echo Thanh cong: da phat hanh %TAG%.
echo GitHub Actions se tu dong build va tao release.
pause
endlocal
