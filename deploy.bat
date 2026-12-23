@echo off
cd /d C:\Users\Admin\Desktop\Auuki

echo ==========================================
echo 1. Cleaning backup and patch artifacts
echo ==========================================
del /s /q src\*.bak* 2>nul
del /s /q *.patch *.rej 2>nul

echo ==========================================
echo 2. Building production bundle for GitHub Pages
echo ==========================================
if exist dist rmdir /s /q dist
call npx parcel build src/index.html --public-url ./ --no-source-maps

if errorlevel 1 (
    echo Build failed!
    pause
    exit /b 1
)

echo ==========================================
echo 3. Committing and pushing source changes (if any)
echo ==========================================
git add -A
git diff --cached --quiet
if errorlevel 1 (
    git commit -m "Update Auuki source"
    git push origin master
    if errorlevel 1 (
        echo Push to master failed!
        pause
        exit /b 1
    )
) else (
    echo No staged changes to commit on master.
)

echo ==========================================
echo 4. Publishing dist/ via clean orphan gh-pages push
echo ==========================================
set "GH_PAGES_TMP=%TEMP%\auuki-gh-pages"
if exist "%GH_PAGES_TMP%" rmdir /s /q "%GH_PAGES_TMP%"
mkdir "%GH_PAGES_TMP%"
xcopy /e /i /q dist "%GH_PAGES_TMP%\dist"

pushd "%GH_PAGES_TMP%\dist"
git init -b gh-pages
git config user.name "pepe.lisbon"
git config user.email "25418720+pepelisbon@users.noreply.github.com"
git add -A
git commit -m "Deploy Auuki Humon Hex build"
git remote add origin https://github.com/pepelisbon/Auuki.git
git push -u --force origin gh-pages
set "PUSH_ERR=%ERRORLEVEL%"
popd

rmdir /s /q "%GH_PAGES_TMP%" 2>nul

if not "%PUSH_ERR%"=="0" (
    echo gh-pages push failed!
    pause
    exit /b 1
)

echo ==========================================
echo Done!
echo App will be at: https://pepelisbon.github.io/Auuki/
echo ==========================================
pause