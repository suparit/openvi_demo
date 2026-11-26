from pathlib import Path

INPUT_FILE = "dist/OpenVI_STUDIO_Rack_Composer.html"  # produced by: python build.py
OUTPUT_FILE = "OpenVI_Demo_Release.html"

content = Path(INPUT_FILE).read_text(
    encoding="utf-8",
    errors="ignore"
)

rename_map = {
    "OpenVIChassisKernel": "OVK",
    "OpenVIGlobalLight": "BusA",
    "OpenVIGlobalVibration": "BusB",

    "OpenVIAnalogMeter": "W1",
    "OpenVI7SegmentDisplay": "W2",
    "OpenVICrtFmcUnit": "W3",
    "OpenVI3DRotaryKnob": "W4",

    "RackComposer": "LayoutEngine",
    "RACK_MANIFEST": "RM"
}

for old_name, new_name in rename_map.items():
    content = content.replace(old_name, new_name)

Path(OUTPUT_FILE).write_text(
    content,
    encoding="utf-8"
)

print(f"Generated: {OUTPUT_FILE}")
