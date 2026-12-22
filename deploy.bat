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
echo 3. Committing and pushing source to master
echo ==========================================
git add -A
git commit -m "Humon Hex + Train.Red FYER + no-backend mode + Intervals.icu direct API key; Strava removed"
git push origin master

echo ==========================================
echo 4. Publishing dist/ to gh-pages branch
echo ==========================================
call npx gh-pages -d dist -m "Deploy Auuki Humon Hex build"

echo ==========================================
echo Done!
echo Now open: https://github.com/pepelisbon/Auuki/settings/pages
echo Set Source: Deploy from a branch -> gh-pages -> / (root) -> Save
echo App will be at: https://pepelisbon.github.io/Auuki/
echo ==========================================
pause