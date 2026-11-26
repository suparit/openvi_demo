python build.py || exit /b 1
html-minifier-terser ^
dist\OpenVI_STUDIO_Rack_Composer.html ^
--collapse-whitespace ^
--remove-comments ^
--minify-css true ^
--minify-js true ^
-o OpenVI_Demo_Min.html
