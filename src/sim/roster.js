// The players. Stats run 0..1. `skill` is used only when the computer plays them.
// reach: how high, in metres, this player meets a serve; about one and a half times their height.
export const ROSTER = [
  { id: 'mika', name: 'Mika', reach: 2.55, skill: 0.30, style: { attack: 0.35, slice: 0.2, lob: 0.25 }, stats: { speed: 0.55, power: 0.45, control: 0.6, serve: 0.4, net: 0.4 }, trait: 'Steady all-rounder' },
  { id: 'tomas', name: 'Tomás', reach: 2.68, skill: 0.38, style: { attack: 0.55, slice: 0.1, drop: 0.25 }, stats: { speed: 0.6, power: 0.6, control: 0.45, serve: 0.4, net: 0.35 }, trait: 'Heavy topspin, loves clay' },
  { id: 'ada', name: 'Ada', reach: 2.64, skill: 0.46, style: { attack: 0.85, net: 0.3, slice: 0.05 }, stats: { speed: 0.45, power: 0.85, control: 0.4, serve: 0.75, net: 0.45 }, trait: 'Hits everything hard' },
  { id: 'yuki', name: 'Yuki', reach: 2.55, left: true, skill: 0.55, style: { attack: 0.35, slice: 0.5, lob: 0.35, drop: 0.35 }, stats: { speed: 0.8, power: 0.35, control: 0.75, serve: 0.35, net: 0.5 }, trait: 'Left-handed, quick, crafty' },
  { id: 'luca', name: 'Luca', reach: 2.71, skill: 0.63, style: { attack: 0.6, net: 0.8, slice: 0.45 }, stats: { speed: 0.55, power: 0.55, control: 0.55, serve: 0.8, net: 0.9 }, trait: 'Serves and charges the net' },
  { id: 'priya', name: 'Priya', reach: 2.53, skill: 0.72, style: { attack: 0.5, slice: 0.3, drop: 0.3 }, stats: { speed: 0.7, power: 0.55, control: 0.85, serve: 0.5, net: 0.6 }, trait: 'Finds the lines' },
  { id: 'jonah', name: 'Jonah', reach: 2.86, skill: 0.82, style: { attack: 0.8, net: 0.25, slice: 0.15 }, stats: { speed: 0.6, power: 0.9, control: 0.6, serve: 0.95, net: 0.5 }, trait: 'The biggest serve on tour' },
  { id: 'ines', name: 'Inès', reach: 2.62, skill: 0.94, style: { attack: 0.65, net: 0.4, slice: 0.35, drop: 0.3 }, stats: { speed: 0.85, power: 0.75, control: 0.85, serve: 0.7, net: 0.75 }, trait: 'World number one' },
];
export const byId = (id) => ROSTER.find((p) => p.id === id) || ROSTER[0];
