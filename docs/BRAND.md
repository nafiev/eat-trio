# EatTrio identity

The final owner-approved identity combines the W01 wordmark and L20 mark.
The header and README use the exact original horizontal vector lockup;
the mark is used alone as the app/favicon icon. The lockup SVG contains
vector outlines, not an externally loaded font, and is served locally.

| Asset | Purpose | SHA-256 |
|---|---|---|
| [brand-lockup.svg](../icons/brand-lockup.svg) | Exact W01+L20 original, 512×136 viewBox | `5fadac363516793a8a58d7799c20ce023151e041978337284f9377930d6bf8db` |
| [icon.svg](../icons/icon.svg) | Exact original L20 mark | `a0bf8771d5a4c83a845343abddaf7c3bb7d8ea33e8765b1139d1bd2301c3fec7` |
| [icon-512.png](../icons/icon-512.png) | Original approved raster, square app/brand mark | `4f09bdbeb6d4ef4f401f3368ec76e5060da8181738ed9b3e6afd550ae2559671` |

The 192×192 raster and maskable PNGs are derived from the approved L20
vector with no shape or color redraw. The maskable SVG positions the exact
original mark in the center of a full cream background (`#FFF4D7`), scaled
to remain inside the central 80% maskable safe circle. Standard icon
transparency is retained in the original SVG and regular PNGs.

The logo is a home-navigation control, not only decoration: the image has
empty alternate text inside the semantic button whose accessible label is
“EatTrio — go to Today”; focus, back/date elements and draft-safe Today
navigation remain intact. The public PWA and browser manifest use the same
local brand assets, with versioned shell caching.
