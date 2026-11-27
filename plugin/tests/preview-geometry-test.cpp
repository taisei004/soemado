// SPDX-License-Identifier: GPL-2.0-or-later
#include "preview-geometry.h"
#include <cmath>
#include <cstdlib>
#include <cstdio>
#include <initializer_list>

static void check(bool condition, const char *message)
{
    if (!condition) { std::fprintf(stderr, "%s\n", message); std::exit(1); }
}

int main()
{
    // Fixed expected rendered rectangles: wide, tall, odd, and portrait canvas.
    const struct { int w, h, cw, ch, x, y, vw, vh; } cases[] = {
        {1000, 600, 1920, 1080, 10, 25, 980, 551},
        {1000, 400, 1920, 1080, 163, 10, 675, 380},
        {1001, 601, 1920, 1080, 10, 25, 981, 551},
        {600, 1000, 1080, 1920, 25, 10, 551, 980},
    };
    for (const auto &c : cases) {
        const auto v = pt03::fitPreview(c.w, c.h, c.cw, c.ch);
        std::printf("%dx%d canvas %dx%d: viewport %d,%d %dx%d\n", c.w, c.h, c.cw, c.ch, v.x, v.y, v.width, v.height);
        check(v.x == c.x && v.y == c.y && v.width == c.vw && v.height == c.vh, "OBS viewport mismatch");
        for (double dpi : {1.0, 1.25, 1.5, 2.0}) {
            // Logical mouse positions at left/right button locations, including
            // near the canvas edges where the former margin error was largest.
            for (double fraction : {.01, .25, .75, .99}) {
                const double logicalX = (c.x + c.vw * fraction) / dpi;
                const double logicalY = (c.y + c.vh * .9) / dpi;
                double x, y;
                check(pt03::previewToCanvas(v, logicalX * dpi, logicalY * dpi, c.cw, c.ch, false, x, y), "Interior rejected");
                check(std::abs(x - c.cw * fraction) < 1e-6 && std::abs(y - c.ch * .9) < 1e-6, "DPI coordinate mismatch");
            }
        }
        double x, y;
        check(!pt03::previewToCanvas(v, c.x - 1, c.y, c.cw, c.ch, false, x, y), "Margin accepted");
        check(!pt03::previewToCanvas(v, c.x + c.vw, c.y, c.cw, c.ch, false, x, y), "Right edge accepted");
        check(pt03::previewToCanvas(v, c.x - 1, c.y, c.cw, c.ch, true, x, y) && x < 0, "Outside drag rejected");
    }
    check(!pt03::fitPreview(20, 20, 1920, 1080).valid(), "Empty viewport accepted");
    check(!pt03::fitPreview(1000, 600, 0, 1080).valid(), "Empty canvas accepted");
    std::puts("Preview geometry checks passed");
}
