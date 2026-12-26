# Design spec — Golden Set

Updated: 2026-12-26
Sources: no brand guide exists. Drawn from the tennis court itself: painted lines, service boxes, net tape, optic-yellow balls, and between-the-wars Riviera tennis posters.

## Idea
The interface is a court painted flat. The main menu is half a court seen from above: the back court is Tour, the service boxes are Quick match and Practice, the tramlines are Locker and Settings. Every divider is a painted line of one weight. The selection marker is a tennis ball that hops from box to box and casts a shadow. Panels take the colour of the current venue's court. The live 3D court is always behind.

## 1. Tokens

### Colour
| Token | Value | Use |
|---|---|---|
| `--line` | `#fbfbf2` | Painted lines, text on court and ink |
| `--ball` | `#dcf03c` | Selection ball, focus, the one primary action on a screen |
| `--ball-2` | `#ebfb62` | Primary action when pointed at or pressed |
| `--veil` | `--ink` at 72% | Touch controls, and behind the pause menu |
| `--ink` | `#0f1b42` | Text on line and ball, scoreboard plates |
| `--ink-2` | `#24346b` | Second plate on ink |
| `--court` | per venue | Panel colour |
| `--court-2` | per venue | Pressed or alternate box |
| `--fault` | `#ff5a4d` | Out, net, fault |
| `--gold` | `#ffc531` | Golden shot, trophies |

| Venue | `--court` | `--court-2` |
|---|---|---|
| Cala Rossa (hard) | `#2546a8` | `#1c3789` |
| Pineta (clay) | `#a8431f` | `#8a3417` |
| Wren Lawn (grass) | `#2f6b34` | `#245528` |
| Skyline (night hard) | `#4a2a94` | `#392074` |

### Typography
One family, Jost variable (weight 100–900), a geometric sans in the 1920s manner. The wordmark is not set in type: it is drawn as painted lines.
| Token | Weight | Size / line height | Use |
|---|---|---|---|
| `--type-title` | 600 | clamp(28px, 4.4vw, 56px) / 1 | Screen titles, point calls |
| `--type-box` | 600 | clamp(20px, 2.4vw, 32px) / 1.1 | Court boxes |
| `--type-action` | 600 | 18px / 1.1 | Buttons |
| `--type-score` | 600 | 20–26px / 1 | Scoreboard, fixed-width cells |
| `--type-body` | 450 | 16px / 1.45 | Everything else, never below 14px |

Sentence case everywhere.

### Spacing and layout
Scale: 4, 8, 12, 16, 24, 32, 48, 72. Painted line: `--paint` = clamp(3px, 0.35vw, 5px); the baseline is twice that. Breakpoints: narrow ≤ 560px wide, short ≤ 480px high. All edges respect safe-area insets.

### Shape and depth
Square corners: courts have none that are round. Only the ball, the touch controls and the timing ring are round. No shadows except the ball's.

### Motion
The ball hops between boxes in 280 ms on a parabola with a squash on landing. Screens change with a 220 ms cut from the net side. Reduced motion: the ball moves without a hop, no camera shake, no slow-motion zoom.

## 2. Components and patterns
- **Court menu:** boxes separated by painted lines, text at the lower left of its box, the selection ball at the top right.
- **On-court guides:** rings that look painted: white for where the ball lands and where to meet it, `--ball` for the closing timing ring and the aim, `--gold` during a golden shot.
- **Player ratings:** a line of paint on `--ink-2`; what titles have added is `--gold`.
- **Primary button:** solid `--ball` with `--ink` text. At most one on a screen.
- **Secondary button:** a box with a painted outline.
- **Choice row:** boxes in a line sharing dividers, the chosen one filled with `--line` and `--ink` text.
- **Scoreboard:** two rows on `--ink`, the server marked by a ball.
- **Call:** one or two words, large, on a single `--court` strip that spans the screen like the net tape.

## 3. Avoid
All-caps labels, eyebrow text, rounded cards, drop shadows, glass blur, gradient fills, arrows after labels, emoji, numbered section labels.

## 4. Accessibility
Text contrast at least 4.5:1 on its own plate. Focus is the ball plus a 3px `--ball` outline. Touch targets at least 44px. Calls are given in words and sound, not by colour alone. Ball colour can be changed to orange or white-pink for visibility.

## 5. Themes
One theme that takes each venue's court colour.

## 6. Gaps
None open.
