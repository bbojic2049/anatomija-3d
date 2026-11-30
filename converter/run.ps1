# Rebuilds everything in viewer\public\data from the Z-Anatomy file. Run from the project root:
#   powershell -ExecutionPolicy Bypass -File converter\run.ps1
$blender = "$env:LOCALAPPDATA\Programs\blender-4.2.3-windows-x64\blender.exe"
$blend = "$env:LOCALAPPDATA\anatomija-3d-work\z-anatomy\Startup.blend"
py -m unittest discover -s converter\tests -t .
if ($LASTEXITCODE) { exit 1 }
& $blender -b $blend --python converter\export_data.py | Select-String 'EXPORT_DATA_DONE|Traceback'
& $blender -b $blend --python converter\export_layers.py | Select-String 'LAYER_DONE|EXPORT_LAYERS_DONE|Traceback'
py -m converter.check_output
exit $LASTEXITCODE
