@echo off
rem ============================================================
rem  Remplace le lien de reconstruction de nuit d'un jeu par son
rem  Deploy Hook Cloudflare, puis l'envoie sur GitHub. Il demande
rem  le jeu et l'adresse. L'adresse est un secret : elle reste
rem  dans cette fenetre, pas dans le chat.
rem ============================================================
cd /d "%~dp0"
node scripts\set-deploy-hook.mjs
pause
