from PIL import Image
import os

folder = "apps/activity/public/zxc-cat-frames-png"
files = sorted(
    f for f in os.listdir(folder) if f.endswith(".png")
)

frames = [
    Image.open(os.path.join(folder, f)).convert("RGBA")
    for f in files
]

if len(frames) != 37:
    raise ValueError(f"Expected 37 frames, found {len(frames)}")

width, height = frames[0].size
sheet = Image.new("RGBA", (width * len(frames), height))

for i, frame in enumerate(frames):
    if frame.size != (width, height):
        raise ValueError(f"Different size: {files[i]}")
    sheet.paste(frame, (i * width, 0))

sheet.save(
    "apps/activity/public/zxc-cat-sprite.png",
    optimize=True
)

print("Created frames:", len(frames))
print("Sprite size:", sheet.size)
