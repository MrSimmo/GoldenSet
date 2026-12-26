Transparent materials write to every render target of the pass, not just colour, and `opacity` does not protect the others.

Dust, light cones and rings overwrote the normals behind them, so ambient occlusion drew dark shapes the size of the whole quad. Give every transparent material the alpha-0 `mrtNode` in `Gfx.tame()`. For the same reason, additive haze should carry its strength in opacity rather than colour.
