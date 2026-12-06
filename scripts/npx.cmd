@echo off
setlocal
set "NODE_DIR=%~dp0..\.tools\node"
if exist "%NODE_DIR%\node.exe" set "PATH=%NODE_DIR%;%PATH%"
call "%NODE_DIR%\npx.cmd" %*
exit /b %ERRORLEVEL%
