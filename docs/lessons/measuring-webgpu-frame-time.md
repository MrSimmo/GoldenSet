Counting `requestAnimationFrame` callbacks says nothing about WebGPU cost: frames pile up in a queue and the number comes out many times too high.

Wait for `device.queue.onSubmittedWorkDone()` after each frame, and advance `renderer._nodes.nodeFrame` if the page's own loop is stopped, or once-per-frame passes silently skip their work. Check draw calls and triangles to be sure the scene was drawn. `tools/perf.mjs` does all three.
