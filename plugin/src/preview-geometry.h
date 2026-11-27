// SPDX-License-Identifier: GPL-2.0-or-later
#pragma once

namespace pt03 {
struct PreviewViewport {
    int x = 0, y = 0, width = 0, height = 0;
    bool valid() const { return width > 0 && height > 0; }
};

// Match OBSBasic::ResizePreview/GetScaleAndCenterPos and RenderMain in OBS
// 31.1.1 and 32.2.2. Sizes and the 10px editing margin are physical pixels.
inline PreviewViewport fitPreview(int pixelWidth, int pixelHeight, int canvasWidth, int canvasHeight)
{
    constexpr int edge = 10;
    const int availableWidth = pixelWidth - edge * 2;
    const int availableHeight = pixelHeight - edge * 2;
    if (availableWidth <= 0 || availableHeight <= 0 || canvasWidth <= 0 || canvasHeight <= 0)
        return {};
    const double aspect = double(canvasWidth) / canvasHeight;
    float scale;
    int centeredWidth, centeredHeight;
    if (double(availableWidth) / availableHeight > aspect) {
        scale = float(availableHeight) / float(canvasHeight);
        centeredWidth = int(double(availableHeight) * aspect);
        centeredHeight = availableHeight;
    } else {
        scale = float(availableWidth) / float(canvasWidth);
        centeredWidth = availableWidth;
        centeredHeight = int(float(availableWidth) / aspect);
    }
    return {edge + availableWidth / 2 - centeredWidth / 2,
            edge + availableHeight / 2 - centeredHeight / 2,
            int(scale * float(canvasWidth)), int(scale * float(canvasHeight))};
}

inline bool previewToCanvas(const PreviewViewport &viewport, double pixelX, double pixelY,
                            int canvasWidth, int canvasHeight, bool allowOutside, double &x, double &y)
{
    if (!viewport.valid() || canvasWidth <= 0 || canvasHeight <= 0) return false;
    x = (pixelX - viewport.x) * canvasWidth / viewport.width;
    y = (pixelY - viewport.y) * canvasHeight / viewport.height;
    return allowOutside || (x >= 0 && y >= 0 && x < canvasWidth && y < canvasHeight);
}
} // namespace pt03
